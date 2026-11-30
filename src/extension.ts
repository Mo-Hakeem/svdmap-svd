import * as path from 'path';
import * as vscode from 'vscode';
import { parseSvd } from './parser';
import { getSvdWebviewContent } from './webview';

class SvdViewProvider implements vscode.CustomReadonlyEditorProvider {
  public static readonly viewType = 'svdmap.svdView';

  public openCustomDocument(uri: vscode.Uri): vscode.CustomDocument {
    return { uri, dispose: () => {} };
  }

  public async resolveCustomEditor(document: vscode.CustomDocument, webviewPanel: vscode.WebviewPanel): Promise<void> {
    webviewPanel.webview.options = { enableScripts: true };
    const baseName = path.basename(document.uri.fsPath) || document.uri.fsPath;
    webviewPanel.title = `${baseName} (svd)`;

    const raw = await vscode.workspace.fs.readFile(document.uri);
    const parsed = parseSvd(Buffer.from(raw).toString('utf8'));
    webviewPanel.webview.html = getSvdWebviewContent(parsed, baseName);

    const msgSub = webviewPanel.webview.onDidReceiveMessage(async (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'openRaw') await vscode.commands.executeCommand('vscode.openWith', document.uri, 'default');
      else if (msg.type === 'copy' && typeof msg.text === 'string') await vscode.env.clipboard.writeText(msg.text);
    });
    webviewPanel.onDidDispose(() => { msgSub.dispose(); });
  }
}

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(SvdViewProvider.viewType, new SvdViewProvider(), { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.commands.registerCommand('svdmap.openViewer', async (uri?: vscode.Uri) => {
      const target = uri ?? vscode.window.activeTextEditor?.document.uri;
      if (target) await vscode.commands.executeCommand('vscode.openWith', target, SvdViewProvider.viewType);
    })
  );
}

export function deactivate(): void {}
