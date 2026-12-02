import * as path from 'path';
import * as vscode from 'vscode';
import { diffSvd, parseSvd } from './parser';
import { getSvdWebviewContent } from './webview';

class SvdViewProvider implements vscode.CustomReadonlyEditorProvider {
  public static readonly viewType = 'svdmap.svdView';

  constructor(private context: vscode.ExtensionContext) {}

  public openCustomDocument(uri: vscode.Uri): vscode.CustomDocument {
    return { uri, dispose: () => {} };
  }

  public async resolveCustomEditor(document: vscode.CustomDocument, webviewPanel: vscode.WebviewPanel): Promise<void> {
    webviewPanel.webview.options = { enableScripts: true };
    const fsPath = document.uri.fsPath;
    const baseName = path.basename(fsPath) || fsPath;
    webviewPanel.title = `${baseName} (svd)`;

    let initialized = false;
    const load = async () => {
      try {
        const raw = await vscode.workspace.fs.readFile(document.uri);
        const parsed = parseSvd(Buffer.from(raw).toString('utf8'));
        let baselineDiff;
        const bp = this.context.workspaceState.get<string>('svdmap.baseline');
        if (bp) {
          try {
            const braw = await vscode.workspace.fs.readFile(vscode.Uri.file(bp));
            baselineDiff = diffSvd(parsed, parseSvd(Buffer.from(braw).toString('utf8')));
          } catch { /* baseline unreadable */ }
        }
        if (!initialized) {
          initialized = true;
          webviewPanel.webview.html = getSvdWebviewContent(parsed, baseName, baselineDiff);
        } else {
          void webviewPanel.webview.postMessage({
            type: 'update',
            payload: { fileName: baseName, ...parsed, baselineDiff },
          });
        }
      } catch (err) {
        initialized = false;
        webviewPanel.webview.html = `<!DOCTYPE html><body style="font-family:sans-serif;padding:16px;color:#f48771">
          Failed to parse SVD file: ${String(err)}</body>`;
      }
    };

    await load();

    const msgSub = webviewPanel.webview.onDidReceiveMessage(async (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'openRaw') await vscode.commands.executeCommand('vscode.openWith', document.uri, 'default');
      else if (msg.type === 'copy' && typeof msg.text === 'string') await vscode.env.clipboard.writeText(msg.text);
      else if (msg.type === 'readLive' && Array.isArray(msg.reads)) {
        const session = vscode.debug.activeDebugSession;
        if (!session) {
          void webviewPanel.webview.postMessage({ type: 'liveValues', values: {}, error: 'No active debug session' });
          return;
        }
        const values: Record<string, string> = {};
        for (const r of msg.reads.slice(0, 200)) {
          try {
            const res = await session.customRequest('readMemory', {
              memoryReference: '0x' + Number(r.addr).toString(16),
              count: r.count || 4,
            });
            if (res && typeof res.data === 'string') {
              try {
                values[String(r.key ?? r.addr)] = Buffer.from(res.data, 'base64').toString('hex').toUpperCase();
              } catch {
                values[String(r.key ?? r.addr)] = res.data;
              }
            } else {
              values[String(r.key ?? r.addr)] = '';
            }
          } catch {
            values[String(r.key ?? r.addr)] = '';
          }
        }
        void webviewPanel.webview.postMessage({ type: 'liveValues', values });
      }
    });

    let timer: ReturnType<typeof setTimeout> | undefined;
    const scheduleLoad = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void load(); }, 250);
    };
    const watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(vscode.Uri.file(path.dirname(fsPath)), baseName)
    );
    watcher.onDidChange(scheduleLoad);
    watcher.onDidCreate(scheduleLoad);

    webviewPanel.onDidDispose(() => {
      if (timer) clearTimeout(timer);
      watcher.dispose();
      msgSub.dispose();
    });
  }
}

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(SvdViewProvider.viewType, new SvdViewProvider(context), { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.commands.registerCommand('svdmap.openViewer', async (uri?: vscode.Uri) => {
      const target = uri ?? vscode.window.activeTextEditor?.document.uri;
      if (target) await vscode.commands.executeCommand('vscode.openWith', target, SvdViewProvider.viewType);
    }),
    vscode.commands.registerCommand('svdmap.setBaseline', async () => {
      const uris = await vscode.window.showOpenDialog({ canSelectMany: false, filters: { 'SVD files': ['svd'] } });
      if (uris && uris[0]) {
        await context.workspaceState.update('svdmap.baseline', uris[0].fsPath);
        vscode.window.showInformationMessage('SvdMap baseline set: ' + uris[0].fsPath);
      }
    }),
    vscode.commands.registerCommand('svdmap.clearBaseline', async () => {
      await context.workspaceState.update('svdmap.baseline', undefined);
      vscode.window.showInformationMessage('SvdMap baseline cleared.');
    })
  );
}

export function deactivate(): void {}
