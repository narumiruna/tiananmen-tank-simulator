"""Rebuild src/beijing.json from the repository root (Python 3.11+, after npm ci):

    uv run --with osmium==4.4.0 tools/extract-beijing.py /path/to/beijing.osm.pbf

Geofabrik Beijing extract, data timestamp 2026-12-20T21:21:20Z:
https://download.geofabrik.de/asia/china/beijing.html
© OpenStreetMap contributors, https://www.openstreetmap.org/copyright
The extracted road database is available under the Open Database License (ODbL) 1.0.
https://opendatacommons.org/licenses/odbl/1-0/

Use the pinned snapshot, not an arbitrary latest copy. When updating it, review
way IDs, junctions and distance tests together before changing the checksum.
"""

import hashlib
import json
import math
import subprocess
import sys
from itertools import pairwise
from pathlib import Path

import osmium

SHA256 = "0297021689a88aa717948eee54c8200e9a84d20f59df60656f4cafb75c7dc20d"

# Junctions in metres. OSM ways often stop on opposite sides of an intersection.
# Use one shared point at its centre, not separate turns into each carriageway.
xidan = (-2004.5, -64.7)
dongdan = (1754, -40.8)
xuanwu = (-2011.9, 758.3)
chongwen = (1763.1, 753.1)
wangfujing = (1195.7, -40.4)
wangfujing_north = (1197.7, -315.9)
dongdan_north = (1757.7, -298.3)
west_gate = (-157.7, -34)
east_gate = (153.8, -34)
west_square = (-157, 793.3)
east_square = (155, 789.5)
xinhua_north = (-1258.4, -35)
xinhua_south = (-1169.2, 755)
rongxian_west = (-2010.4, 274.2)
rongxian_middle = (-1169.4, 281.1)
rongxian_east = (-832.5, 291)
shibei_north = (-794.1, -32.4)
bingbu_south = (-837.3, 754.4)
hall_north = (-490.6, -33.5)
hall_south = (-519, 754)
xijiaomin_west = (-839, 547.5)
xijiaomin_middle = (-523.2, 589.3)
xijiaomin_east = (-157, 589.3)
xiagongfu_west = (796.6, -227.6)
xiagongfu_east = (1197.9, -185.3)
zhengyi_north = (781, -41)
zhengyi_south = (768.2, 751.3)
taijichang_south = (1189.4, 753)
dahua_north = (1586.2, -40.2)
toutiao_west = (1191.9, 220.1)
toutiao_east = (1579.3, 210)
xindalu = (154.5, 487.4)
dongjiaomin_west = (263.6, 596.3)
dongjiaomin_zhengyi = (775.2, 567.8)
dongjiaomin_taijichang = (1189.4, 566.5)
dongjiaomin_dahua = (1572.3, 631.5)
dongjiaomin_east = (1758.6, 652.3)

# Name, playable full width (estimate, not a survey), mandatory junctions,
# OSM way IDs by carriageway. Order runs east or south regardless of oneway.
# At the square the two Chang'an street names overlap; split at the flag axis
# and level the centre to z=-34 so the northern edge stops at the plaza bank.
roads = [
    ("西长安街", 56,
     [xidan, xinhua_north, shibei_north, hall_north, (-220, -34), west_gate, (0, -34)],
     [1071049924, 1080862517, 127843729, 175598146, 127843732],
     [175598144, 234194885, 1015784060, 30042275, 1015784061]),
    ("东长安街", 56,
     [(0, -34), east_gate, (220, -34), zhengyi_north, wangfujing, dahua_north, dongdan],
     [127843732, 127843726, 175598131, 1069152822, 1010385358, 162382435, 1060946275],
     [1015784061, 175226609, 226280292, 4484630]),
    ("宣武门内大街", 44, [xidan, rongxian_west, xuanwu],
     [30042374, 141524726, 190441563, 190438906],
     [154865086, 1071049928, 1071049906, 162362277, 225935793, 127844299]),
    ("崇文门内大街", 44, [dongdan, dongjiaomin_east, chongwen],
     [127843742, 1060946273, 195186214, 723617931], [195186212, 195186213, 173319135]),
    # The last links into Xuanwumen junction are unnamed in OSM.
    ("宣武门东大街", 46, [xuanwu, xinhua_south],
     [127844315, 184540652, 194267359, 194267360], [184540648, 225935790, 33612719]),
    ("前门西大街", 46, [xinhua_south, bingbu_south, hall_south, west_square],
     [194267354, 1140792813, 1070838875, 225932290],
     [1424222213, 172805320, 1145602707, 127844297]),
    ("前门东大街", 46, [west_square, (0, 791.1), east_square, zhengyi_south, taijichang_south],
     [127844301, 4908400, 184540880, 1067065527],
     [29549788, 128490592, 1362527643, 1060946258]),
    ("崇文门西大街", 46, [taijichang_south, chongwen],
     [1115884115, 207327840, 1052210027], [1181110240, 121782621]),
    ("广场西侧路", 26, [west_gate, xijiaomin_east, west_square], [675930560]),
    ("广场东侧路", 26, [east_gate, xindalu, east_square], [4231223]),

    # West of the Great Hall. Exit onto the plaza south of the building.
    ("北新华街", 24, [xinhua_north, rongxian_middle, xinhua_south],
     [1051962151, 127844296], [1051962151, 1424222212]),
    ("西绒线胡同", 18, [rongxian_west, rongxian_middle],
     [8365690, 154860702], [154860701, 154860702]),
    ("东绒线胡同", 12, [rongxian_middle, rongxian_east], [30833852]),
    ("石碑胡同", 14, [shibei_north, rongxian_east], [101833597]),
    ("兵部洼胡同", 14, [rongxian_east, xijiaomin_west, bingbu_south], [4263918]),
    ("人大会堂西路", 20, [hall_north, xijiaomin_middle, hall_south], [127844311, 161809912]),
    ("西交民巷", 16, [xijiaomin_west, xijiaomin_middle, xijiaomin_east], [60266744, 30834547]),

    # Stop at Dongdan Santiao before the pedestrian precinct farther north.
    ("王府井大街", 26, [wangfujing_north, xiagongfu_east, wangfujing], [162382436], [33612208]),
    ("东单三条", 20, [wangfujing_north, dongdan_north],
     [24476426, 1058329401, 184541684, 229706839],
     [24476426, 1058329401, 184541684, 229706838]),
    ("东单北大街", 42, [dongdan_north, dongdan], [302881844], [195186211, 127843727]),
    ("南河沿大街", 24, [xiagongfu_west, zhengyi_north], [173229518]),
    ("霞公府街", 14, [xiagongfu_west, xiagongfu_east], [162382438]),
    ("正义路", 32, [zhengyi_north, dongjiaomin_zhengyi, zhengyi_south],
     [127843403], [59181715, 1060946259]),
    ("台基厂大街", 24, [wangfujing, toutiao_west, dongjiaomin_taijichang, taijichang_south],
     [127843506, 1181110238]),
    ("大华路", 18, [dahua_north, toutiao_east, dongjiaomin_dahua], [1060946274, 540489677, 42675751]),
    ("台基厂头条", 12, [toutiao_west, toutiao_east], [59181748]),
    ("新大路", 16, [xindalu, (266.1, 488.7), dongjiaomin_west], [42710191]),
    ("东交民巷", 18, [dongjiaomin_west, dongjiaomin_zhengyi, dongjiaomin_taijichang,
                  dongjiaomin_dahua, dongjiaomin_east], [24804550]),
]


def project(node):
    a = (node.lon - 116.39131) * 85480
    b = (39.90558 - node.lat) * 111000
    c, s = math.cos(0.0385), math.sin(0.0385)
    return a * c - b * s, 34 + a * s + b * c


def read_ways(path):
    with path.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != SHA256:
            raise ValueError("Wrong Beijing snapshot; check the timestamp and SHA-256")
    ids = {i for _, _, _, *lanes in roads for lane in lanes for i in lane}
    pbf = osmium.FileProcessor(path).with_locations()
    pbf.with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
    river = 523763740  # Outer Golden Water River at the five bridges
    ids.add(river)
    outlines = []
    ways = {}
    for way in pbf:
        if way.id in ids:
            ways[way.id] = [project(node) for node in way.nodes]
        elif "building" in way.tags and way.is_closed():
            start = way.nodes[0]
            if 116.36 < start.lon < 116.42 and 39.89 < start.lat < 39.92:
                outlines.append([project(node) for node in way.nodes])
    return ways, outlines, ways[river]


def interpolate(line, at):
    if at <= line[0][0]:
        return line[0][1]
    for (a, u), (b, v) in pairwise(line):
        if at <= b:
            return u + (v - u) * (at - a) / (b - a)
    return line[-1][1]


def simplify(points):
    # Bound lateral error on the chosen axis to 1.6 m at all source bends.
    # Rounding each coordinate to 0.1 m then adds at most 0.071 m.
    ends = [points[0], points[-1]]
    errors = [abs(y - interpolate(ends, x)) for x, y in points]
    if max(errors) <= 1.6:
        return ends
    i = errors.index(max(errors))
    return simplify(points[:i + 1])[:-1] + simplify(points[i:])


def extract(ways, name, width, junctions, *lanes):
    dx, dz = (abs(b - a) for a, b in zip(junctions[0], junctions[-1]))
    # Xindalu turns a corner, so only its Z coordinates remain monotone.
    vertical = dz > dx or junctions != sorted(junctions)

    def orient(p):
        return p[::-1] if vertical else p

    # Sample both carriageways at every bend in either of them, not at equal
    # node indices. A single-way section can be common to both lists of IDs.
    lines = [sorted({orient(p) for i in lane for p in ways[i]}) for lane in lanes]
    stations = sorted({x for line in lines for x, _ in line})
    centre = [(x, sum(interpolate(line, x) for line in lines) / len(lines)) for x in stations]
    anchors = [orient(p) for p in junctions]
    points = [anchors[0]]
    for a, b in pairwise(anchors):
        inside = [p for p in centre if a[0] < p[0] < b[0]]
        points.extend(simplify([a, *inside, b])[1:])
    return {
        "name": name,
        "width": width,
        "points": [[round(v, 1) for v in orient(p)] for p in points],
    }


def skyline(outlines, network):
    # Reserve the foreground for detailed shopfronts. Use the bounding rectangles
    # of larger mapped buildings set back from the road, never inferred lane data.
    def clearance(x, z, road):
        for (u, v), (a, b) in pairwise(road["points"]):
            dx, dz = a - u, b - v
            t = ((x - u) * dx + (z - v) * dz) / (dx * dx + dz * dz)
            t = min(1, max(0, t))
            yield math.hypot(x - u - t * dx, z - v - t * dz) - road["width"] / 2

    for points in outlines:
        xs, zs = zip(*points)
        x, z = (round((min(axis) + max(axis)) / 2) for axis in (xs, zs))
        w, d = (round(max(axis) - min(axis)) for axis in (xs, zs))
        if not (-2200 < x < 1980 and -550 < z < 1050 and 16 <= min(w, d) <= max(w, d) <= 155):
            continue
        if abs(x) < 470 + w / 2 and -190 - d / 2 <= z <= 805 + d / 2:
            continue
        distance = min(gap for road in network for gap in clearance(x, z, road))
        if 33 + math.hypot(w, d) / 2 < distance < 290:
            yield [x, z, w, d]


def write(target, data):
    formatted = subprocess.check_output(
        ["node_modules/.bin/biome", "format", f"--stdin-file-path={target}"],
        input=json.dumps(data, ensure_ascii=False).encode(),
    )
    target.write_bytes(formatted)


if __name__ == "__main__":
    ways, outlines, water = read_ways(Path(sys.argv[1]))
    data = [extract(ways, *road) for road in roads]
    write(Path("src/beijing.json"), data)
    write(Path("src/beijing-landscape.json"), {
        "river": [[round(value, 1) for value in point] for point in water],
        "buildings": list(skyline(outlines, data)),
    })
