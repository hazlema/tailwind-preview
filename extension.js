const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const LOG_PREFIX = '[Tailwind Preview]';
const INFO_FILE_NAME = 'info.html';
const TAILWIND_CDN_PLACEHOLDER_REGEX = /\[tailwind cdn\]/gi;
const TAILWIND_CDN_SNIPPET = '<script src="https://cdn.tailwindcss.com"></script>';

const prepareTempFilePath = (context) => {
	const fallbackDir = path.join(os.tmpdir(), 'tailwind-preview');
	const storageCandidates = [
		context.globalStorageUri?.fsPath,
		context.globalStoragePath,
		fallbackDir
	].filter(Boolean);

	for (const dir of storageCandidates) {
		try {
			fs.mkdirSync(dir, { recursive: true });
			return {
				webview: path.join(dir, 'preview.html'),
				browser: path.join(dir, 'browser-preview.html')
			};
		} catch (error) {
			console.error(`${LOG_PREFIX} Failed to prepare storage directory at ${dir}`, error);
		}
	}

	return null;
};

const buildBrowserHtml = (bodyContent) => {
	if (bodyContent.trim().match(/^\s*<!DOCTYPE/i) || bodyContent.trim().match(/^\s*<html/i)) {
		return bodyContent;
	}
	
	return `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	${TAILWIND_CDN_SNIPPET}
	<title>Tailwind Preview</title>
</head>
<body>
${bodyContent}
</body>
</html>`;
};

const openInBrowser = (filePath) => {
	if (!filePath) {
		vscode.window.showErrorMessage('No preview file available to open in browser');
		return;
	}

	console.log(`${LOG_PREFIX} Attempting to open: ${filePath}`);
	
	// VS Code's openExternal doesn't reliably open file:// URLs in browser
	// Use system command directly instead
	const platform = os.platform();
	let cmd, args, env;
	
	if (platform === 'darwin') {
		cmd = 'open';
		args = [filePath];
		env = process.env;
	} else if (platform === 'win32') {
		cmd = 'cmd';
		args = ['/c', 'start', '', filePath];
		env = process.env;
	} else {
		// Linux: Launch browser directly to avoid xdg-open issues with sandboxing
		cmd = 'brave-browser';
		args = ['--no-sandbox', '--disable-gpu', filePath];
		env = { ...process.env };
	}
	
	console.log(`${LOG_PREFIX} Executing: ${cmd} ${args.join(' ')}`);
	
	const child = spawn(cmd, args, { 
		detached: true, 
		stdio: ['ignore', 'pipe', 'pipe'],
		shell: platform === 'win32',
		env: env
	});
	
	child.stdout?.on('data', (data) => {
		console.log(`${LOG_PREFIX} stdout: ${data}`);
	});
	
	child.stderr?.on('data', (data) => {
		console.error(`${LOG_PREFIX} stderr: ${data}`);
	});
	
	child.on('error', (error) => {
		console.error(`${LOG_PREFIX} spawn error:`, error);
		vscode.window.showErrorMessage(`Failed to open browser: ${error.message}`);
	});
	
	child.on('exit', (code) => {
		console.log(`${LOG_PREFIX} Process exited with code: ${code}`);
		if (code === 0) {
			vscode.window.showInformationMessage('Preview opened in browser');
		}
	});
	
	child.unref();
};



function activate(context) {
	// vscode.window.showInformationMessage('Tailwind Preview Extension Activated!');
	let currentPanel = null;
	let activeEditor = vscode.window.activeTextEditor;
	const tempFilePaths = prepareTempFilePath(context);
	let updateTimeout = null;
	let isProcessingClick = false;
	const infoFilePath = path.join(context.extensionPath || __dirname, INFO_FILE_NAME);

	/**
	 * Loads the informational HTML when no HTML editor is active.
	 * @returns {string}
	 */
	const readInfoHtml = () => {
		try {
			if (fs.existsSync(infoFilePath)) {
				return fs.readFileSync(infoFilePath, 'utf8');
			}
			console.warn(`${LOG_PREFIX} Info file not found at ${infoFilePath}`);
		} catch (error) {
			console.error(`${LOG_PREFIX} Failed to load info file from ${infoFilePath}`, error);
		}
		return '<body style="font-family:system-ui;padding:1rem;">Open an HTML file to preview it.</body>';
	};

	const updateWebview = (panel, editor) => {
		if (!panel) {
			return;
		}

		if (!editor || editor.document.languageId !== 'html') {
			panel.webview.html = readInfoHtml();
			return;
		}

		const content = editor.document.getText();
		const htmlContent = buildWebviewHtml(panel.webview, content);

		if (tempFilePaths) {
			try {
				fs.writeFileSync(tempFilePaths.webview, htmlContent);
				fs.writeFileSync(tempFilePaths.browser, buildBrowserHtml(content));
			} catch (error) {
				console.error(`${LOG_PREFIX} Failed to write preview files`, error);
			}
		} else {
			console.warn(`${LOG_PREFIX} Skipping preview write because no storage directory is available.`);
		}

		panel.webview.html = htmlContent;
	};

	/**
	 * Injects a CSP that explicitly allows the Tailwind CDN so the preview works
	 * in packaged builds where remote scripts are blocked by default.
	 */
	const buildWebviewHtml = (webview, bodyContent) => {
		const cspSource = webview.cspSource;

		if (bodyContent.trim().match(/^\s*<!DOCTYPE/i) || bodyContent.trim().match(/^\s*<html/i)) {
			vscode.window.showInformationMessage('Header tags detected, skipping header inserts');
			const finalContent = bodyContent.replace(
				TAILWIND_CDN_PLACEHOLDER_REGEX,
				TAILWIND_CDN_SNIPPET
			);

			const toolbarHtml = `
	<div class="preview-toolbar" style="position: fixed; bottom: 20px; right: 20px; z-index: 9999;">
		<button type="button" id="openInBrowserBtn" style="background: #000000; color: white; border: none; padding: 12px 20px; border-radius: 50px; cursor: pointer; font-size: 0.875rem; opacity: 0.2; transition: opacity 0.3s ease; box-shadow: 0 2px 8px rgba(0,0,0,0.3);" onmouseover="this.style.opacity='0.9'" onmouseout="this.style.opacity='0.2'">🌐 Open in Browser</button>
	</div>
	<script>
		(function() {
			const vscode = acquireVsCodeApi();
			const btn = document.getElementById('openInBrowserBtn');
			if (btn) {
				btn.addEventListener('mousedown', function(e) {
					e.preventDefault();
					e.stopPropagation();
					e.stopImmediatePropagation();
					vscode.postMessage({ command: 'openInBrowser' });
					vscode.postMessage({ command: 'lockUpdate' });
					return false;
				}, true);
			}
			})();
	</script>
</body>`;
			return finalContent.replace(/<\/body>/i, toolbarHtml);
		}

		return `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${cspSource} https: data:; style-src 'unsafe-inline' https: ${cspSource}; script-src 'unsafe-inline' ${cspSource} https://cdn.tailwindcss.com;">
	${TAILWIND_CDN_SNIPPET}
	<title>Tailwind Preview</title>
	<style>
		body {
			margin: 0;
			padding: 0;
		}
		.preview-toolbar {
			position: fixed;
			bottom: 20px;
			right: 20px;
			z-index: 9999;
			pointer-events: auto;
		}
		.preview-toolbar button {
			background: #000000;
			color: white;
			border: none;
			padding: 12px 20px;
			border-radius: 50px;
			cursor: pointer;
			font-size: 0.875rem;
			pointer-events: auto;
			opacity: 0.2;
			transition: opacity 0.3s ease;
			box-shadow: 0 2px 8px rgba(0,0,0,0.3);
		}
		.preview-toolbar button:hover {
			opacity: 0.9;
		}
	</style>
</head>
<body>
${bodyContent}
	<div class="preview-toolbar">
		<button type="button" id="openInBrowserBtn">🌐 Open in Browser</button>
	</div>
	<script>
		(function() {
			const vscode = acquireVsCodeApi();
			const btn = document.getElementById('openInBrowserBtn');
			if (btn) {
				btn.addEventListener('mousedown', function(e) {
					e.preventDefault();
					e.stopPropagation();
					e.stopImmediatePropagation();
					vscode.postMessage({ command: 'openInBrowser' });
					vscode.postMessage({ command: 'lockUpdate' });
					return false;
				}, true);
			}
		})();
	</script>
</body>
</html>`;
	};

	// Command to open the preview panel
	const disposable = vscode.commands.registerCommand('tailwindPreview.openPreview', () => {
		if (!currentPanel) {
			currentPanel = vscode.window.createWebviewPanel(
				'htmlPreview',
				'Tailwind Preview',
				vscode.ViewColumn.Beside,
				{ enableScripts: true }
			);

			currentPanel.onDidDispose(() => {
				currentPanel = null;
			}, null, context.subscriptions);

			// Handle messages from webview
			currentPanel.webview.onDidReceiveMessage(message => {
				console.log(`${LOG_PREFIX} Received message from webview:`, message);
				switch (message.command) {
				case 'lockUpdate':
					isProcessingClick = true;
					setTimeout(() => { isProcessingClick = false; }, 1000);
					break;
				case 'openInBrowser':
					console.log(`${LOG_PREFIX} Opening in browser: ${tempFilePaths?.browser}`);
					vscode.window.showInformationMessage('Opening preview in browser...');
					isProcessingClick = true;
					openInBrowser(tempFilePaths?.browser);
					setTimeout(() => { isProcessingClick = false; }, 1000);
					break;
				}
			}, null, context.subscriptions);
		}

		updateWebview(currentPanel, activeEditor);
	});

	// Update preview when active editor changes
	vscode.window.onDidChangeActiveTextEditor(editor => {
		if (isProcessingClick) {
			console.log(`${LOG_PREFIX} Ignoring editor change during button click`);
			return;
		}
		activeEditor = editor;
		if (currentPanel) {
			updateWebview(currentPanel, activeEditor);
		}
	}, null, context.subscriptions);

	// Update preview when document content changes (with debounce)
	vscode.workspace.onDidChangeTextDocument(event => {
		if (
			currentPanel &&
			activeEditor &&
			event.document === activeEditor.document &&
			event.document.languageId === 'html'
		) {
			if (updateTimeout) {
				clearTimeout(updateTimeout);
			}
			updateTimeout = setTimeout(() => {
				updateWebview(currentPanel, activeEditor);
			}, 300);
		}
	}, null, context.subscriptions);

	context.subscriptions.push(disposable);
}

function deactivate() { }

module.exports = {
	activate,
	deactivate
};
