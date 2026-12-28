// Reports where the Claude desktop app's window is, while it can be seen. macOS gives window positions to any program;
// it does not say where the prompt box is without the Accessibility permission, so perch.js works that out.
// Started by perch.js with osascript; ends with the widget.
ObjC.import('Foundation');
ObjC.import('CoreGraphics');
ObjC.import('signal');

function run([parent, app]) {
  const out = $.NSFileHandle.fileHandleWithStandardOutput;
  let last = null;
  for (;;) {
    if ($.kill(Number(parent), 0) !== 0) return;
    const list = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(1 | 16, 0))) || []; // on screen, without the desktop
    const above = [];
    let found = null;
    for (const w of list) { // front to back
      if (w.kCGWindowOwnerPID === Number(parent) || w.kCGWindowLayer !== 0 || w.kCGWindowAlpha === 0) continue;
      const { X, Y, Width, Height } = w.kCGWindowBounds;
      if (w.kCGWindowOwnerName === app && Width >= 480 && Height >= 360) { found = [X, Y, Width, Height]; break; }
      above.push([X, Y, Width, Height]);
    }
    const now = JSON.stringify(found ? { window: found, above: above.slice(0, 60) } : {});
    if (now !== last) out.writeData($(`${now}\n`).dataUsingEncoding($.NSUTF8StringEncoding));
    last = now;
    $.NSThread.sleepForTimeInterval(0.3);
  }
}
