"""Videoda mashinalarni sanash: Aqlli svetofor uchun kompyuter ko'rishi prototipi.

    .venv\\Scripts\\python.exe -m pip install ultralytics     (bir marta o'rnatiladi)
    .venv\\Scripts\\python.exe vision\\count.py --manba chorraha.mp4 --korsat

Chiziq va zona kadr o'lchamiga nisbatan (0 dan 1 gacha) beriladi:
    --chiziq 0,0.6,1,0.6                        gorizontal chiziq kadr balandligining 60% ida (sukut)
    --chiziq 0.5,0,0.5,1                        vertikal chiziq kadr o'rtasida
    --zona 0.3,0.5,0.7,0.5,0.7,0.95,0.3,0.95    navbat zonasi (4 nuqtali to'rtburchak)
Manba: video fayl, kamera oqimi (rtsp://...) yoki veb-kamera raqami (0).

Natija runs/count/ papkasida:
    <video>_natija.mp4   ramkalar, chiziq va hisob chizilgan video
    <video>_hisob.csv    har 10 soniyadagi hisob (hokimiyat hisobotlari uchun)
"""
import argparse
import csv
from pathlib import Path

import cv2
import numpy as np
from ultralytics import solutions

# COCO sinflari: faqat transport sanaladi
VEHICLES = {2: "yengil", 3: "mototsikl", 5: "avtobus", 7: "yuk"}
COCO_NAMES = {"car": "yengil", "motorcycle": "mototsikl", "bus": "avtobus", "truck": "yuk"}


def points(text: str, w: int, h: int) -> list[tuple[int, int]]:
    v = [float(x) for x in text.split(",")]
    return [(int(v[i] * w), int(v[i + 1] * h)) for i in range(0, len(v), 2)]


def main() -> None:
    ap = argparse.ArgumentParser(description="Videoda mashinalarni sanash")
    ap.add_argument("--manba", required=True, help="video fayl, rtsp:// manzil yoki veb-kamera raqami")
    ap.add_argument("--model", default="yolo26n.pt", help="YOLO model fayli (o'qitilgani: best.pt)")
    ap.add_argument("--chiziq", default="0,0.6,1,0.6", help="sanash chizig'i: x1,y1,x2,y2 (0..1)")
    ap.add_argument("--zona", default=None, help="navbat zonasi: x1,y1,...,x4,y4 (0..1)")
    ap.add_argument("--conf", type=float, default=0.3, help="eng past ishonch darajasi")
    ap.add_argument("--korsat", action="store_true", help="ishlayotganda oynada ko'rsatish (q - to'xtatish)")
    a = ap.parse_args()

    src = int(a.manba) if a.manba.isdigit() else a.manba
    cap = cv2.VideoCapture(src)
    if not cap.isOpened():
        raise SystemExit(f"Video ochilmadi: {a.manba}")
    w, h = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    zone = np.array(points(a.zona, w, h), np.int32) if a.zona else None

    # ByteTrack: har bir mashinaga raqam berib, kadrdan kadrga kuzatadi (oddiy protsessorda ham tez)
    counter = solutions.ObjectCounter(model=a.model, region=points(a.chiziq, w, h), classes=list(VEHICLES),
                                      conf=a.conf, tracker="bytetrack.yaml", show=False, verbose=False, line_width=2)

    out_dir = Path("runs/count")
    out_dir.mkdir(parents=True, exist_ok=True)
    name = f"kamera{src}" if isinstance(src, int) else Path(a.manba).stem
    writer = cv2.VideoWriter(str(out_dir / f"{name}_natija.mp4"), cv2.VideoWriter_fourcc(*"mp4v"), fps, (w, h))

    rows, frame_i, max_zone, res = [], 0, 0, None
    step = max(1, int(round(fps * 10)))
    print(f"Boshlandi: {a.manba} ({w}x{h}, {fps:.0f} kadr/s). To'xtatish: Ctrl+C yoki oynada q")
    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            res = counter(frame)
            im = res.plot_im
            in_zone = 0
            if zone is not None:
                for box in getattr(counter, "boxes", []):
                    cx, cy = float(box[0] + box[2]) / 2, float(box[1] + box[3]) / 2
                    if cv2.pointPolygonTest(zone, (cx, cy), False) >= 0:
                        in_zone += 1
                max_zone = max(max_zone, in_zone)
                cv2.polylines(im, [zone], True, (0, 165, 255), 2)
                cv2.putText(im, f"Navbat zonasida: {in_zone}", (20, h - 24), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 165, 255), 2)
            writer.write(im)
            if frame_i % step == 0:
                rows.append([round(frame_i / fps, 1), res.in_count, res.out_count, res.in_count + res.out_count, in_zone])
            if a.korsat:
                cv2.imshow("Aqlli svetofor - mashina sanash", im)
                if cv2.waitKey(1) & 0xFF == ord("q"):
                    break
            frame_i += 1
    except KeyboardInterrupt:
        pass
    finally:
        cap.release()
        writer.release()
        cv2.destroyAllWindows()

    if res is None:
        raise SystemExit("Videoda birorta ham kadr o'qilmadi.")
    secs = frame_i / fps
    total = res.in_count + res.out_count
    rows.append([round(secs, 1), res.in_count, res.out_count, total, None])
    with open(out_dir / f"{name}_hisob.csv", "w", newline="", encoding="utf-8") as f:
        wr = csv.writer(f)
        wr.writerow(["soniya", "kirdi", "chiqdi", "jami", "zonada"])
        wr.writerows(rows)

    print(f"\nVideo: {secs:.0f} s, {frame_i} kadr")
    print(f"Chiziqdan o'tdi: {total} ta (bir tomonga {res.in_count}, qarshi tomonga {res.out_count})")
    for cls, c in (res.classwise_count or {}).items():
        n = c.get("IN", 0) + c.get("OUT", 0)
        if n:
            print(f"  {COCO_NAMES.get(cls, cls)}: {n}")
    if secs > 0:
        print(f"Taxminiy oqim: soatiga ~{total / secs * 3600:.0f} ta mashina")
    if zone is not None:
        print(f"Navbat zonasida eng ko'pi: {max_zone} ta mashina")
    print(f"Natija: {out_dir / f'{name}_natija.mp4'}  va  {out_dir / f'{name}_hisob.csv'}")


if __name__ == "__main__":
    main()
