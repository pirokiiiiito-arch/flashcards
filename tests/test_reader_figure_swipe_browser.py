"""Native Chromium touch regression for the shared illustrated reader card.

Serves the actual mixed template, figure-card implementation, CSS and pager from
this checkout. Only the book payload is synthetic. CDP sends browser input;
JavaScript TouchEvent dispatch is deliberately not used. This is not an iPhone
or Safari device test. --diagnose includes the observed touch event sequence.
"""
import argparse
import base64
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import shutil
import struct
import threading
import traceback
from urllib.parse import urlsplit
import zlib

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
FIXTURE_PATH = "/templates/reader/v2/__figure_swipe_test__.html"


def synthetic_cover():
    """A portrait PNG made from geometric colours; no source book or artwork."""
    width, height = 160, 220
    raw = b"".join(b"\0" + bytes((95, 139, 157) if y < 160 else (218, 230, 229)) * width
                   for y in range(height))

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    png = (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
           + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))
    return "data:image/png;base64," + base64.b64encode(png).decode("ascii")


def fixture_html():
    book = dict(
        id="synthetic-figure-swipe-v1", kind="mixed", title="図版の操作検査", totalScans=3,
        status="合成データによる検査", figureCardVersion=1,
        entries=[
            dict(kind="text", scan=1, blocks=[dict(type="body", text="図版の前にある検査用の本文です。")]),
            dict(kind="image", scan=1, id="synthetic-cover", title="図版 1", alt="検査用の表紙",
                 src=synthetic_cover(), caption="操作検査用の合成画像です。\n二行目も短い説明文です。"),
            dict(kind="text", scan=2, blocks=[dict(type="body", text="図版の次の検査用本文です。" * 60)]),
        ],
    )
    source = (ROOT / "templates/reader/v2/mixed.html").read_text(encoding="utf-8")
    payload = json.dumps(book, ensure_ascii=False).replace("<", r"\u003c")
    source, count = re.subn(r"<script>window\.READER_BOOK=.*?</script>",
                            lambda _: "<script>window.READER_BOOK=" + payload + ";</script>",
                            source, count=1, flags=re.S)
    if count != 1:
        raise AssertionError("The actual mixed template's book payload was not found")
    engine = '<script src="./standard.js"></script>'
    if source.count(engine) != 1:
        raise AssertionError("The actual standard pager script was not found")
    source = source.replace(engine,
                            '<script src="/reader/library/bookmaker-history-figure.js"></script>\n' + engine)
    # Observe without cancelling events, changing touch-action, or calling page
    # navigation from an input handler. The production card owns its own events.
    observer = """<script>
window.__touchTrace=[];
for(const type of ['touchstart','touchmove','touchend','touchcancel']){
 window.addEventListener(type,event=>{
  const row={type,cancelable:event.cancelable,touches:event.touches.length,
   changed:event.changedTouches.length,target:event.target.id||event.target.className,
   trusted:event.isTrusted,inReader:!!event.target.closest?.('#reader-main')};
  window.__touchTrace.push(row);
  setTimeout(()=>{row.prevented=event.defaultPrevented;},0);
 },{capture:true,passive:true});
}
</script>"""
    return source.replace("</head>", observer + "</head>", 1).encode("utf-8")


@contextmanager
def serve_fixture():
    markup = fixture_html()

    class Handler(SimpleHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_GET(self):
            if urlsplit(self.path).path == FIXTURE_PATH:
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(markup)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(markup)
            else:
                super().do_GET()

    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(ROOT)))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield "http://127.0.0.1:" + str(server.server_port) + FIXTURE_PATH
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


def touches(cdp, kind, points):
    cdp.send("Input.dispatchTouchEvent", dict(type=kind, touchPoints=[
        dict(id=i + 1, x=x, y=y, radiusX=3, radiusY=3, force=1)
        for i, (x, y) in enumerate(points)
    ]))


def drag(page, cdp, point, dy=0, *, dx=0, fingers=1, cancel=False):
    x, y = point
    offsets = [0] if fingers == 1 else [-25, 25]
    touches(cdp, "touchStart", [(x + offset, y) for offset in offsets])
    for step in range(1, 7):
        touches(cdp, "touchMove", [(x + offset + dx * step / 6, y + dy * step / 6) for offset in offsets])
        page.wait_for_timeout(25)
    touches(cdp, "touchCancel" if cancel else "touchEnd", [])


def settle(page):
    page.wait_for_function("() => !StandardReader.inspect().paintPending")
    # Detect a second navigation from the other listener on the same main node.
    page.wait_for_timeout(220)


def card_point(page, surface, dx=0):
    if surface in ("image", "caption"):
        selector = "#figure-image" if surface == "image" else "#figure-caption"
        box = page.locator(selector).bounding_box()
        if not box or box["width"] < 10 or box["height"] < 10:
            raise AssertionError("The real card surface is not visible: " + surface)
        return [box["x"] + box["width"] / 2, box["y"] + min(box["height"] / 2, 28)]
    return page.locator("#reader-main").evaluate("""(main,dx)=>{
      const r=main.getBoundingClientRect();
      const sides=dx<0 ? [r.right-3,r.left+3] : [r.left+3,r.right-3];
      for(const x of sides){
       const y=r.top+r.height/2, target=document.elementFromPoint(x,y);
       if(target && main.contains(target) && !target.closest('button,a,input,img,#figure-caption'))return [x,y];
      }
      throw Error('No actual non-interactive reader margin was found');
    }""", dx)


def exercise(page, cdp, *, diagnose=False, cases=None):
    page.wait_for_function("() => window.StandardReader && StandardReader.inspect().pages>2 && !StandardReader.inspect().paintPending")
    page.evaluate("document.fonts.ready")
    image_pages = page.evaluate("StandardReader.pageManifest().map((p,i)=>p.kind==='image'?i:-1).filter(i=>i>=0)")
    if len(image_pages) != 1 or image_pages[0] < 1:
        raise AssertionError("The fixture must have one short-caption card with a prior and following page")
    card = image_pages[0]
    cases = [] if cases is None else cases

    def reset(*, fresh=False):
        nonlocal page, cdp
        if fresh:
            # A new tab has no prior page-scale override or restored zoom.
            # Reloading the same URL can retain the previous viewport scale.
            old_page, url = page, page.url
            page = old_page.context.new_page()
            page.goto(url, wait_until="load")
            cdp = page.context.new_cdp_session(page)
            old_page.close()
            page.wait_for_function("() => window.StandardReader && StandardReader.inspect().pages>2 && !StandardReader.inspect().paintPending")
            page.evaluate("document.fonts.ready")
        else:
            cdp.send("Emulation.setPageScaleFactor", {"pageScaleFactor": 1})
        page.wait_for_function("() => !StandardReader.inspect().zoomed")
        page.evaluate("n=>StandardReader.gotoPage(n)", card)
        page.wait_for_function("n=>StandardReader.inspect().index===n && !StandardReader.inspect().paintPending", arg=card)
        page.wait_for_selector("#figure-stage:not([hidden]) .figure-bundle:not(.bookmaker-original-only)")
        page.evaluate("window.__touchTrace=[]")

    def record(name, expected, action, *, fresh=False):
        reset(fresh=fresh)
        observed = action() or {}
        settle(page)
        state = page.evaluate("StandardReader.inspect()")
        trace = page.evaluate("window.__touchTrace")
        trusted = bool(trace) and all(event["trusted"] for event in trace)
        on_reader = any(event["type"] == "touchstart" and event["inReader"] for event in trace)
        checks = observed.pop("checks", {})
        result = dict(case=name, before=card, expected=expected, after=state["index"],
                      passed=state["index"] == expected and trusted and on_reader and not state["warning"] and all(checks.values()),
                      trustedInput=trusted, startedOnReader=on_reader,
                      scale=page.evaluate("visualViewport.scale"), warning=state["warning"])
        if checks:
            result["checks"] = checks
        if observed:
            result["observed"] = observed
        if diagnose or not result["passed"]:
            result["touchEvents"] = trace
        cases.append(result)

    for surface in ("image", "caption", "margin"):
        for direction, dx, dy, delta in (("up", 0, -90, 1), ("down", 0, 90, -1),
                                          ("left", -90, 0, 1), ("right", 90, 0, -1)):
            record(surface + "_" + direction, card + delta,
                   lambda s=surface, x=dx, y=dy: drag(page, cdp, card_point(page, s, x), y, dx=x))

    def tap():
        point = card_point(page, "image")
        touches(cdp, "touchStart", [point])
        touches(cdp, "touchEnd", [])

    record("image_tap_no_turn", card, tap)
    record("short_motion_no_turn", card, lambda: drag(page, cdp, card_point(page, "caption"), -18))
    record("two_fingers_no_turn", card,
           lambda: drag(page, cdp, card_point(page, "image"), -75, fingers=2))
    record("cancel_no_turn", card, lambda: drag(page, cdp, card_point(page, "image"), -90, cancel=True))

    def viewport():
        return page.evaluate("""() => ({scale:visualViewport.scale,
          left:visualViewport.offsetLeft,top:visualViewport.offsetTop})""")

    def native_pinch():
        box = page.locator("#figure-image").bounding_box()
        if not box:
            raise AssertionError("The native pinch must start on the real figure image")
        before = viewport()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        # Same physical two-touch sequence as the existing plant/word native
        # pinch regressions: both fingers start together and spread gradually.
        touches(cdp, "touchStart", [(x - 35, y), (x + 35, y)])
        for step in range(1, 7):
            half = 35 + (88 - 35) * step / 6
            touches(cdp, "touchMove", [(x - half, y), (x + half, y)])
            page.wait_for_timeout(35)
        touches(cdp, "touchEnd", [])
        page.wait_for_timeout(250)
        after = viewport()
        return dict(checks=dict(nativePinchZoom=after["scale"] > 1.2),
                    viewportBefore=before, viewportAfter=after)

    record("native_pinch_zoom_no_turn", card, native_pinch, fresh=True)

    def native_zoomed_pan():
        pinch = native_pinch()
        before = viewport()
        trace_start = page.evaluate("window.__touchTrace.length")
        # CDP touch coordinates are in the main frame viewport. Its centre is
        # over the card after pinching about the image, with room to pan upward.
        point = page.evaluate("[innerWidth/2,innerHeight/2]")
        drag(page, cdp, point, -75)
        page.wait_for_timeout(180)
        after = viewport()
        pan_trace = page.evaluate("n=>window.__touchTrace.slice(n)", trace_start)
        moved = abs(after["left"] - before["left"]) > 1 or abs(after["top"] - before["top"]) > 1
        started = any(event["type"] == "touchstart" and event["inReader"] for event in pan_trace)
        return dict(checks=dict(nativePinchZoom=pinch["checks"]["nativePinchZoom"],
                                panStartedOnReader=started, visualViewportMoved=moved,
                                zoomRetained=after["scale"] > 1.2),
                    viewportBeforePan=before, viewportAfterPan=after)

    record("native_zoomed_pan_no_turn", card, native_zoomed_pan, fresh=True)

    def zoomed_drag():
        # This changes Chromium's own visual viewport, not a JS zoomed flag or
        # image transform. Real iPhone pinch behaviour still needs a device.
        cdp.send("Emulation.setPageScaleFactor", {"pageScaleFactor": 2})
        page.wait_for_function("() => StandardReader.inspect().zoomed && visualViewport.scale>1.5")
        drag(page, cdp, [100, 320], -75)

    record("browser_zoom_no_turn", card, zoomed_drag)
    record("after_zoom_reset_one_turn", card + 1,
           lambda: drag(page, cdp, card_point(page, "image"), -90))
    return cases


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--executable", default=os.environ.get("CHROME_PATH") or shutil.which("google-chrome"))
    parser.add_argument("--report", type=Path)
    parser.add_argument("--diagnose", action="store_true", help="Include observed touch events; failures still fail the run")
    args = parser.parse_args()
    report = dict(browser="Chromium", input="CDP native touch", iphoneDeviceTest=False, cases=[], errors=[])
    try:
        with serve_fixture() as url, sync_playwright() as playwright:
            launch = dict(headless=True, args=["--no-sandbox"])
            if args.executable:
                launch["executable_path"] = args.executable
            browser = playwright.chromium.launch(**launch)
            try:
                context = browser.new_context(viewport=dict(width=390, height=844),
                                              is_mobile=True, has_touch=True, device_scale_factor=1,
                                              locale="ja-JP", service_workers="block")
                context.on("page", lambda opened: opened.on("pageerror", lambda error: report["errors"].append(str(error))))
                page = context.new_page()
                page.goto(url, wait_until="load")
                cdp = context.new_cdp_session(page)
                report["browserVersion"] = browser.version
                exercise(page, cdp, diagnose=args.diagnose, cases=report["cases"])
            finally:
                browser.close()
    except Exception as error:
        report["errors"].append(type(error).__name__ + ": " + str(error))
        report["exceptionTrace"] = traceback.format_exc()
    report["passed"] = bool(report["cases"]) and not report["errors"] and all(case["passed"] for case in report["cases"])
    output = json.dumps(report, ensure_ascii=False, indent=2)
    print(output)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(output + "\n", encoding="utf-8")
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
