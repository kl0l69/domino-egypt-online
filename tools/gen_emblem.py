#!/usr/bin/env python3
"""Generate the Anaconda emblem (coiled snake inside a circle) as SVG."""
import math, json, os

CX, CY = 100.0, 100.0
R0, K = 8.0, 4.35
THETA_MAX = 12.6

def body_polygon():
    n = 420
    left, right = [], []
    for i in range(n + 1):
        t = i / n
        th = THETA_MAX * t                      # 0 at centre -> THETA_MAX at outer end
        r = R0 + K * th
        x = CX + r * math.cos(th)
        y = CY + r * math.sin(th)
        # tangent
        dx = K * math.cos(th) - r * math.sin(th)
        dy = K * math.sin(th) + r * math.cos(th)
        L = math.hypot(dx, dy)
        nx, ny = -dy / L, dx / L
        w = 3.2 + 12.4 * (t ** 0.9)
        half = w / 2.0
        left.append((x + nx * half, y + ny * half))
        right.append((x - nx * half, y - ny * half))
    pts = left + right[::-1]
    return "M " + " L ".join("%.2f %.2f" % p for p in pts) + " Z"

def spine_path():
    pts = []
    for i in range(0, 421, 6):
        t = i / 420
        th = THETA_MAX * t
        r = R0 + K * th
        pts.append((CX + r * math.cos(th), CY + r * math.sin(th)))
    return "M " + " L ".join("%.2f %.2f" % p for p in pts)

def head_geometry():
    th = THETA_MAX
    r = R0 + K * th
    hx, hy = CX + r * math.cos(th), CY + r * math.sin(th)
    dx = K * math.cos(th) - r * math.sin(th)
    dy = K * math.sin(th) + r * math.cos(th)
    L = math.hypot(dx, dy)
    ux, uy = dx / L, dy / L
    ang = math.degrees(math.atan2(uy, ux))
    # head centre sits a little further along the tangent
    cx = hx + ux * 9.0
    cy = hy + uy * 9.0
    return cx, cy, ang, (cx + ux * 13.0, cy + uy * 13.0), (ux, uy)

def build():
    body = body_polygon()
    spine = spine_path()
    hx, hy, ang, (tx, ty), (ux, uy) = head_geometry()
    # perpendicular for the eye
    px, py = -uy, ux
    ex, ey = hx + px * 4.2 + ux * 1.5, hy + py * 4.2 + uy * 1.5
    fork1 = (tx + (ux * 7 - px * 5), ty + (uy * 7 - py * 5))
    fork2 = (tx + (ux * 7 + px * 5), ty + (uy * 7 + py * 5))

    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" role="img" aria-label="Anaconda">
  <defs>
    <linearGradient id="emBody" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#7ef0a6"/>
      <stop offset="0.35" stop-color="#28c274"/>
      <stop offset="0.72" stop-color="#0f8a54"/>
      <stop offset="1" stop-color="#0a5f3d"/>
    </linearGradient>
    <linearGradient id="emHead" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#8ff5b4"/>
      <stop offset="0.6" stop-color="#22b96c"/>
      <stop offset="1" stop-color="#0d7a49"/>
    </linearGradient>
    <radialGradient id="emGlow" cx="50%" cy="45%" r="55%">
      <stop offset="0" stop-color="#10b981" stop-opacity="0.22"/>
      <stop offset="0.62" stop-color="#0b3d2c" stop-opacity="0.30"/>
      <stop offset="1" stop-color="#04100c" stop-opacity="0.55"/>
    </radialGradient>
    <linearGradient id="emRing" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f0d9a0"/>
      <stop offset="0.5" stop-color="#c9a253"/>
      <stop offset="1" stop-color="#8a6a2c"/>
    </linearGradient>
    <filter id="emSoft" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="1.6"/>
    </filter>
  </defs>
  <circle cx="100" cy="100" r="96" fill="url(#emGlow)"/>
  <circle cx="100" cy="100" r="93" fill="none" stroke="url(#emRing)" stroke-width="1.6" opacity="0.75"/>
  <circle cx="100" cy="100" r="84" fill="none" stroke="#d8b978" stroke-width="0.9" stroke-dasharray="2 7" opacity="0.5"/>
  <path d="{body}" fill="url(#emBody)" opacity="0.20" filter="url(#emSoft)" transform="translate(0,1.6)"/>
  <path d="{body}" fill="url(#emBody)"/>
  <path d="{spine}" fill="none" stroke="#062b1c" stroke-width="5.5" stroke-dasharray="1 6" stroke-linecap="round" opacity="0.33"/>
  <path d="{spine}" fill="none" stroke="#c8ffe0" stroke-width="1.6" stroke-linecap="round" opacity="0.20" transform="translate(-1,-1)"/>
  <g transform="translate({hx:.2f},{hy:.2f}) rotate({ang:.2f})">
    <ellipse cx="0" cy="0" rx="15.5" ry="11.2" fill="url(#emHead)"/>
    <ellipse cx="-3" cy="-2.6" rx="11" ry="6.4" fill="#9dfbc0" opacity="0.28"/>
    <circle cx="4.6" cy="4.4" r="2.9" fill="#04170f"/>
    <circle cx="5.6" cy="3.5" r="1.05" fill="#f7e2ab"/>
    <circle cx="10.6" cy="-2.4" r="0.95" fill="#062b1c" opacity="0.65"/>
    <path d="M 15.5 0 L 25 -4.6" stroke="#e0489b" stroke-width="1.7" stroke-linecap="round" fill="none"/>
    <path d="M 15.5 0 L 25 4.6" stroke="#e0489b" stroke-width="1.7" stroke-linecap="round" fill="none"/>
  </g>
</svg>
'''
    return svg

def main():
    svg = build()
    here = os.path.dirname(os.path.abspath(__file__))
    root = os.path.dirname(here)
    with open(os.path.join(root, "icons", "emblem.svg"), "w", encoding="utf-8") as f:
        f.write(svg)
    inline = " ".join(line.strip() for line in svg.splitlines() if not line.strip().startswith("<svg") and not line.strip().startswith("</svg>"))
    inline = svg.replace("\n", " ").replace("  ", " ")
    inline = inline[inline.index(">") + 1: inline.rindex("</svg>")]
    inline = inline.replace('id="emBody"', 'id="emBody"').strip()
    with open(os.path.join(root, "js", "emblem.js"), "w", encoding="utf-8") as f:
        f.write("// Generated by tools/gen_emblem.py — anaconda coiled inside a circle\n")
        f.write("window.EMBLEM_INNER = " + json.dumps(inline, ensure_ascii=False) + ";\n")
        f.write("""window.emblemSVG = function (cls) {
  return '<svg class="' + (cls || '') + '" viewBox="0 0 200 200" role="img" aria-label="Anaconda">' +
    window.EMBLEM_INNER + '</svg>';
};
""")
    print("wrote emblem.svg and emblem.js", len(svg))

main()
