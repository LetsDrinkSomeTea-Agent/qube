"""Erzeugt die SVG-Diagramme der README neu: python3 docs/diagrams/generate.py"""
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from svg import *

OUT = os.path.dirname(os.path.abspath(__file__)) + "/"

def write(name, s):
    open(OUT + name, "w").write(s)

# ---------- Funktionen ----------
cards = [
    ("Spiele als Code", ["Minecraft Java + Bedrock", "Valheim · Terraria · Factorio", "Satisfactory · Web-Spiele", "Neues Spiel = eine Datei"]),
    ("Server verwalten", ["Deploy mit Live-Fortschritt", "Start · Stop · Neustart", "Konsole + Spielerliste", "Einstellungen nachträglich ändern"]),
    ("Daten & Backups", ["Eigenes Volume je Server", "Backups nach Zeitplan", "Wiederherstellen, Upload", "Download als tar"]),
    ("Automatik", ["Auto-Stop ohne Spieler", "Aufbewahrung je Server", "CPU/RAM im Blick", "Speicherlimit je Server"]),
    ("Erreichbarkeit", ["HTTPS mit Traefik", "Tunnel über VPS – ohne Portfreigabe", "Echte Spieler-IP", "SRV- und A-Records automatisch"]),
    ("Bedienung", ["Weboberfläche, auch mobil", "Setup guide Schritt für Schritt", "REST-API mit OpenAPI", "Login + API-Token"]),
]
W, cw, ch, gap, top = 960, 292, 150, 18, 70
body = text(32, 44, "Was qube kann", 20, 700)
for i, (title, items) in enumerate(cards):
    x = 32 + (i % 3) * (cw + gap)
    y = top + (i // 3) * (ch + gap)
    body += f'<rect class="card" x="{x}" y="{y}" width="{cw}" height="{ch}" rx="12" stroke-width="1.2" filter="url(#s)"/>'
    body += f'<rect class="accent" x="{x}" y="{y+18}" width="4" height="22" rx="2"/>'
    body += text(x + 18, y + 35, title, 15, 700)
    for j, item in enumerate(items):
        yy = y + 64 + j * 21
        body += f'<circle class="accent" cx="{x+22}" cy="{yy-4}" r="2.6"/>' + text(x + 34, yy, item, 13, 400, "t muted")
write("features.svg", doc(W, top + 2 * ch + gap + 32, body, "Funktionen von qube"))

# ---------- Architektur ----------
b = ""
b += pill(110, 28, 180, 40, "Admin · Browser")
b += pill(690, 28, 220, 40, "Spieler · Client / Browser")
b += cylinder(400, 24, 180, 50, "DNS-Provider", "SRV- und A-Records")
b += frame(640, 108, 320, 112, "VPS · optional")
b += card(670, 140, 260, 64, "WireGuard + nftables", "Spielports + 80/443, echte IP")
b += frame(40, 250, 920, 340, "qube-Host · Docker")
b += card(80, 290, 200, 60, "Traefik", "HTTPS · Let's Encrypt")
b += card(80, 390, 200, 60, "Web", "Next.js · Login")
b += card(340, 390, 200, 60, "API", "Bun · Elysia", accent=True)
b += cylinder(590, 392, 150, 58, "Daten", "Backups · Einstellungen")
b += card(720, 290, 200, 60, "qube-tunnel", "WireGuard · Routing")
b += frame(320, 482, 620, 92, "Game-Server · je Container + Volume", cls="frame-alt")
b += card(340, 508, 260, 50, "Web-Spiele", "Pixel Party, Yaygara, …")
b += card(640, 508, 280, 50, "Spieleserver", "Minecraft, Valheim, Factorio, …")
# Kanten
b += edge([(200, 68), (200, 290)], "edge-accent", "aa") + edge_label(200, 180, "HTTPS")
b += edge([(800, 68), (800, 140)], "edge-accent", "aa")
b += edge([(800, 204), (800, 290)], "edge-accent", "aa", start=True) + edge_label(800, 248, "UDP 25100")
b += edge([(720, 320), (280, 320)], "edge") + edge_label(612, 320, "80/443 aus dem Tunnel")
b += edge([(180, 350), (180, 390)], "edge")
b += edge([(280, 420), (340, 420)], "edge")
b += edge([(540, 420), (590, 420)], "edge")
b += edge([(440, 450), (440, 482)], "edge") + edge_label(452, 466, "Docker-Socket", "start")
b += edge([(820, 350), (820, 508)], "edge-accent", "aa") + edge_label(820, 432, "Spielports")
b += edge([(80, 330), (60, 330), (60, 533), (340, 533)], "edge")
b += edge([(440, 390), (440, 370), (490, 370), (490, 74)], "edge-dash")
write("architecture.svg", doc(1000, 616, b, "Architektur von qube"))

# ---------- Erreichbarkeit ----------
r = text(32, 44, "Wie Spieler die Server erreichen", 20, 700)
lanes = [
    (32, "Portfreigabe am Router", "frame-alt", [
        ("Spieler", "DOMAIN:Port · https://name.DOMAIN"),
        ("Router zu Hause", "leitet Spielports + 80/443 weiter"),
    ], "Einfach, braucht eine eigene öffentliche IPv4"),
    (500, "Tunnel über einen VPS", "frame", [
        ("Spieler", "play.DOMAIN:Port · https://name.DOMAIN"),
        ("VPS", "25000–25099 TCP+UDP · 80/443"),
        ("WireGuard-Tunnel", "UDP 25100 · Absender-IP bleibt"),
    ], "Ohne Portfreigabe, auch hinter CGNAT"),
]
for x, title, cls, steps, note in lanes:
    r += frame(x, 70, 448, 340, title, cls)
    r += text(x + 16, 116, note, 12, 500, "t muted")
    y = 136
    for i, (t, s) in enumerate(steps):
        r += card(x + 74, y, 300, 56, t, s)
        if i < len(steps) - 1:
            r += edge([(x + 224, y + 56), (x + 224, y + 80)], "edge-accent", "aa")
        y += 80
    r += edge([(x + 224, y - 24), (x + 224, 446)], "edge-accent", "aa")
r += f'<rect class="accent" x="160" y="446" width="680" height="64" rx="12" filter="url(#s)"/>'
r += text(500, 472, "qube-Host", 15, 700, "t on-accent", "middle")
r += text(500, 492, "Spieleserver · Traefik (Weboberfläche + Web-Spiele) · Antworten gehen denselben Weg zurück", 12, 400, "t on-accent", "middle")
write("reachability.svg", doc(980, 530, r, "Erreichbarkeit: Portfreigabe oder Tunnel"))

# ---------- Deploy-Ablauf ----------
steps = [
    ("1", "Spiel wählen", "Formular aus der", "Spiel-Definition"),
    ("2", "POST /servers", "Antwort sofort:", "202 + Job-ID"),
    ("3", "Image ziehen", "Fortschritt in Bytes", "über alle Layer"),
    ("4", "Ports + Container", "freie Ports (Spanne),", "Container + Volume"),
    ("5", "DNS", "SRV-Record für", "Minecraft Java"),
    ("6", "Start", "Adresse zum Kopieren,", "Konsole bereit"),
]
d = text(32, 44, "Ablauf eines Deploys", 20, 700)
d += text(32, 66, "Die Weboberfläche verfolgt jeden Schritt live per Server-Sent Events.", 13, 400, "t muted")
x0, sw = 32, 150
d += f'<rect class="accent-soft" x="{x0+20}" y="108" width="{len(steps)*sw-40}" height="6" rx="3"/>'
for i, (n, t, s1, s2) in enumerate(steps):
    cx = x0 + i * sw + sw / 2 - 10
    d += f'<circle class="accent" cx="{cx}" cy="111" r="16" filter="url(#s)"/>' + text(cx, 116, n, 13, 700, "t on-accent", "middle")
    d += text(cx, 154, t, 14, 700, "t", "middle")
    d += text(cx, 176, s1, 12, 400, "t muted", "middle") + text(cx, 192, s2, 12, 400, "t muted", "middle")
write("deploy.svg", doc(x0 * 2 + len(steps) * sw - 20, 220, d, "Ablauf eines Deploys"))
print("ok")
