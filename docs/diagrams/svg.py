"""Kleine Bausteine für die README-Diagramme (einheitlicher Stil, hell/dunkel)."""
from html import escape

FONT = "Inter, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif"
STYLE = f"""
<style>
  .bg {{ fill: #ffffff; }}
  .frame {{ fill: #f6f3ff; stroke: #ddd3fb; }}
  .frame-alt {{ fill: #f4f7fb; stroke: #d7e0ec; }}
  .card {{ fill: #ffffff; stroke: #e4def5; }}
  .accent {{ fill: #7c3aed; }}
  .accent-soft {{ fill: #ede6ff; }}
  .t {{ font-family: {FONT}; fill: #1f1b2d; }}
  .muted {{ fill: #6b6482; }}
  .on-accent {{ fill: #ffffff; }}
  .label {{ font-family: {FONT}; font-size: 11px; font-weight: 600; letter-spacing: .06em; fill: #7c3aed; }}
  .edge {{ stroke: #8b7fb0; fill: none; stroke-width: 1.6; }}
  .edge-accent {{ stroke: #7c3aed; fill: none; stroke-width: 2.2; }}
  .edge-dash {{ stroke: #a99fc6; fill: none; stroke-width: 1.4; stroke-dasharray: 5 5; }}
  .pill {{ fill: #ffffff; stroke: #7c3aed; stroke-width: 1.4; }}
  .chip {{ fill: #ffffff; stroke: #e4def5; }}
  .arrow {{ fill: #8b7fb0; }}
  .arrow-accent {{ fill: #7c3aed; }}
  @media (prefers-color-scheme: dark) {{
    .bg {{ fill: #0f0d17; }}
    .frame {{ fill: #191527; stroke: #2f2748; }}
    .frame-alt {{ fill: #131824; stroke: #263046; }}
    .card {{ fill: #1d192b; stroke: #342c50; }}
    .accent-soft {{ fill: #2a2142; }}
    .t {{ fill: #ece9f6; }}
    .muted {{ fill: #a39cba; }}
    .label {{ fill: #b39bff; }}
    .edge {{ stroke: #7d7397; }}
    .edge-accent {{ stroke: #9d6bff; }}
    .edge-dash {{ stroke: #6d6487; }}
    .pill {{ fill: #1d192b; stroke: #9d6bff; }}
    .chip {{ fill: #1d192b; stroke: #342c50; }}
    .arrow {{ fill: #7d7397; }}
    .arrow-accent {{ fill: #9d6bff; }}
  }}
</style>
<defs>
  <marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path class="arrow" d="M0,0 L10,5 L0,10 z"/></marker>
  <marker id="aa" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path class="arrow-accent" d="M0,0 L10,5 L0,10 z"/></marker>
  <filter id="s" x="-10%" y="-10%" width="120%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#3b2a7a" flood-opacity=".10"/></filter>
</defs>"""


def doc(w, h, body, title):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" '
            f'aria-label="{escape(title)}"><title>{escape(title)}</title>{STYLE}'
            f'<rect class="bg" width="{w}" height="{h}" rx="16"/>{body}</svg>\n')


def text(x, y, s, size=13, weight=400, cls="t", anchor="start"):
    return (f'<text x="{x}" y="{y}" class="{cls}" font-size="{size}" font-weight="{weight}" '
            f'text-anchor="{anchor}" font-family="{FONT}">{escape(s)}</text>')


def frame(x, y, w, h, label, cls="frame"):
    return (f'<rect class="{cls}" x="{x}" y="{y}" width="{w}" height="{h}" rx="14" stroke-width="1.2"/>'
            f'<text x="{x+16}" y="{y+22}" class="label">{escape(label.upper())}</text>')


def card(x, y, w, h, title, sub=None, accent=False, center=True):
    cls = "accent" if accent else "card"
    tcls = "t on-accent" if accent else "t"
    scls = "t on-accent" if accent else "t muted"
    out = f'<rect class="{cls}" x="{x}" y="{y}" width="{w}" height="{h}" rx="10" stroke-width="1.2" filter="url(#s)"/>'
    cx = x + w / 2 if center else x + 14
    anchor = "middle" if center else "start"
    lines = [] if sub is None else (sub if isinstance(sub, list) else [sub])
    total = 18 + 16 * len(lines)
    ty = y + (h - total) / 2 + 14
    out += text(cx, ty, title, 14, 600, tcls, anchor)
    for i, line in enumerate(lines):
        out += text(cx, ty + 18 + 16 * i, line, 12, 400, scls, anchor)
    return out


def pill(x, y, w, h, title):
    return (f'<rect class="pill" x="{x}" y="{y}" width="{w}" height="{h}" rx="{h/2}"/>'
            + text(x + w / 2, y + h / 2 + 5, title, 13, 600, "t", "middle"))


def cylinder(x, y, w, h, title, sub=None):
    e = 8
    out = (f'<path class="card" stroke-width="1.2" filter="url(#s)" d="M{x},{y+e} a{w/2},{e} 0 0,1 {w},0 v{h-2*e} '
           f'a{w/2},{e} 0 0,1 {-w},0 z"/><path class="card" stroke-width="1.2" d="M{x},{y+e} a{w/2},{e} 0 0,0 {w},0"/>')
    ty = y + h / 2 + (2 if sub is None else -4)
    out += text(x + w / 2, ty + 5, title, 13, 600, "t", "middle")
    if sub:
        out += text(x + w / 2, ty + 21, sub, 11, 400, "t muted", "middle")
    return out


def edge(points, cls="edge", marker="a", start=False):
    d = "M" + " L".join(f"{px},{py}" for px, py in points)
    m = f' marker-end="url(#{marker})"' + (f' marker-start="url(#{marker})"' if start else "")
    return f'<path class="{cls}" d="{d}"{m}/>'


def edge_label(x, y, s, anchor="middle"):
    w = 7 * len(s) + 14
    x0 = x - w / 2 if anchor == "middle" else x
    return (f'<rect class="chip" x="{x0}" y="{y-11}" width="{w}" height="20" rx="10" stroke-width="1"/>'
            + text(x0 + w / 2, y + 3, s, 11, 500, "t muted", "middle"))
