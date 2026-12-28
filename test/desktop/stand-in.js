// A window laid out like the Claude desktop app, with a prompt box and something that can cover it.
const { app, BrowserWindow, screen } = require('electron');

app.whenReady().then(() => {
  const area = screen.getPrimaryDisplay().workArea;
  const win = new BrowserWindow({
    x: area.x + 20, y: area.y + 10, width: Math.min(1000, area.width - 40), height: Math.min(660, area.height - 30), title: 'Claude', autoHideMenuBar: true,
  });
  win.loadURL(`data:text/html,${encodeURIComponent(`<title>Claude</title><style>
    body{margin:0;height:100vh;display:grid;grid-template-columns:280px 1fr;font:15px sans-serif;background:#fff}aside{background:#f7f6f2;padding:20px}
    main{display:flex;flex-direction:column;align-items:center;justify-content:flex-end}
    article{flex:1;width:min(768px,100% - 48px);padding-top:20px;line-height:1.7}
    form{width:min(768px,100% - 48px);box-sizing:border-box;border:1px solid #ccc;border-radius:16px;padding:12px 16px;margin-bottom:37px;display:flex}
    #prompt{flex:1;outline:0;min-height:20px}</style>
    <aside><input placeholder=Search></aside><main><article>${'The date test fails on leap years. I am reading the date helpers first. '.repeat(14)}</article>
    <form><div id=prompt contenteditable role=textbox aria-label="Write your prompt to Claude">Reply to Claude</div></form></main>`)}`);
  let cover;
  globalThis.cover = () => {
    const b = win.getContentBounds();
    cover = new BrowserWindow({ x: b.x + b.width - 520, y: b.y + b.height - 280, width: 470, height: 290, title: 'Something else', autoHideMenuBar: true });
  };
  globalThis.uncover = () => cover.destroy();
  globalThis.main = win;
});
app.on('window-all-closed', () => {});
