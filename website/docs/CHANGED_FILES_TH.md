# รายการไฟล์ที่เพิ่ม / แก้ไข (3D Simulator)

## ไฟล์ใหม่

| ไฟล์ | หน้าที่ |
|---|---|
| `simulator.html` | หน้า VOLTCITY 3D SIMULATOR (แยกจาก Dashboard) |
| `simulator.css` | สไตล์หน้า Simulator (โทนสีเดียวกับ Dashboard) |
| `js/sim/simulator.js` | ตัวควบคุมหน้า: Firebase listener, login/role, แปลงสถานะ MIT เป็นตำแหน่งรถ, คำสั่ง, แผงข้อมูล, mini map, การตรวจข้อมูล/แจ้งเตือน, render loop |
| `js/sim/city.js` | สร้างเมือง: ถนน เส้นจราจร ทางม้าลาย เส้นหยุด ทางเท้า ขอบทาง อาคาร (PBR + หน้าต่างเปิดไฟกลางคืน) สถานีชาร์จ 6 แห่ง หัวชาร์จ 12 หัว EV Hub สวนสาธารณะ ศูนย์ควบคุมพลังงาน ต้นไม้ เสาไฟ ป้ายจราจร แสง กลางวัน/กลางคืน คุณภาพ L/M/H |
| `js/sim/roads.js` | Road Network: waypoint graph, ช่องจอด/คิว/ช่องชาร์จ, หาเส้นทาง (Dijkstra), เลนชิดซ้าย, โค้งเลี้ยว, จุดหยุดที่ทางแยก |
| `js/sim/cars.js` | โมเดลรถ EV 5 แบบ (สร้างด้วยโค้ด ไม่มีไฟล์ภายนอก) + ระบบขับ: เร่ง ชะลอ หยุด เลี้ยว ล้อหมุน ไฟเบรก รักษาระยะคันหน้า |
| `js/sim/cameras.js` | ระบบกล้อง: Orbit, Free (WASD), Ground (ชนอาคารไม่ทะลุ), Top, Follow, Station, Reset |
| `js/sim/textures.js` | Texture แบบ procedural (ถนน ทางเท้า หญ้า อาคาร normal map ป้าย) — ไม่มีไฟล์รูป จึงไม่มีประเด็น License |
| `docs/SIMULATOR_SETUP_TH.md` | คู่มือเปิดใช้งานบนคอมพิวเตอร์ |
| `docs/SIMULATOR_CONTROLS_TH.md` | คู่มือควบคุม Simulator |
| `docs/SIMULATOR_DATA_CONTRACT_TH.md` | Data Contract |
| `docs/SIMULATOR_TEST_REPORT_TH.md` | Test Report (PASS / FAIL / NOT TESTED) |
| `docs/CHANGED_FILES_TH.md` | ไฟล์นี้ |

## ไฟล์เดิมที่แก้ (เพิ่มเท่านั้น ไม่ลบของเดิม)

| ไฟล์ | สิ่งที่เปลี่ยน |
|---|---|
| `index.html` | เพิ่มเมนู **3D Simulator** ในแถบซ้าย และลิงก์ “เปิด 3D Simulator ↗” ที่หัวการ์ดแผนที่ 3 มิติ (2 บรรทัด) |
| `styles.css` | เพิ่ม CSS 1 บรรทัดท้ายไฟล์สำหรับลิงก์ใหม่ |
| `README.md` | เพิ่มหัวข้อ “3D Simulator” |

## ไฟล์ที่ไม่ได้แตะ
`js/main.js`, `js/city3d.js`, `js/firebase-client.js`, `firebase-config.js`, `firebase-config.example.js`, `database.rules.json`, `seed-data.json` และ **MIT (.aia) ไม่ต้องแก้** — คำสั่งทั้งหมดที่ Simulator ใช้อยู่ในรายการที่ MIT เวอร์ชันปัจจุบันรับอยู่แล้ว

(`js/main.js` คือเวอร์ชันที่มีการแก้ 2 จุดจากรอบก่อน — payload ว่าง และตรวจ heartbeat ทุก 2 วินาที — ไม่ได้แก้เพิ่มในรอบนี้)

## Assets ภายนอก
ไม่มีโมเดล 3D หรือรูปภาพจากภายนอก ทุกอย่างสร้างด้วยโค้ด ไลบรารีที่ใช้เป็นเวอร์ชันเดียวกับหน้าเดิม: Three.js 0.180.0 (MIT License) และ Firebase Web SDK 11.10.0 (Apache-2.0) จาก CDN
