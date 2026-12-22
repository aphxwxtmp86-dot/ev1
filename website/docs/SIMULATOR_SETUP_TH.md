# คู่มือเปิดใช้งาน VoltCity 3D Simulator บนคอมพิวเตอร์

> ระยะนี้ใช้งานบนเครื่องของคุณเท่านั้น (local) — ยังไม่ได้ขึ้น public hosting / GitHub Pages
> ต้องต่ออินเทอร์เน็ต เพราะ Three.js, Firebase SDK และฟอนต์โหลดจาก CDN

## 1. ต้องเปิดโฟลเดอร์ใด
โฟลเดอร์ `website/` ของโปรเจกต์ (โฟลเดอร์ที่มีไฟล์ `index.html`, `simulator.html`, `firebase-config.js`)

ถ้าแตกไฟล์ใหม่ ให้ **ใช้ `firebase-config.js` ตัวเดิมของคุณ** (ไฟล์ในแพ็กเกจนี้คือไฟล์เดิมที่คุณส่งมา ไม่ได้แก้)

## 2. ต้องเปิดไฟล์ใด
- หน้า Simulator: `simulator.html`
- หน้า Dashboard เดิม: `index.html` (มีเมนู **3D Simulator** เพิ่มที่แถบซ้าย)

ห้ามดับเบิลคลิกไฟล์เปิดตรง ๆ (`file://...`) เพราะ ES Module และ Firebase จะไม่ทำงาน ต้องเปิดผ่าน Local Server ตามข้อ 3

## 3. ต้องใช้คำสั่งใด
เปิด Command Prompt / PowerShell / Terminal แล้วพิมพ์

```bash
cd path/to/website
python -m http.server 8000
```

- Windows ถ้า `python` ไม่ทำงาน ใช้ `py -m http.server 8000`
- หรือใช้ VS Code ส่วนขยาย **Live Server** คลิกขวา `simulator.html` → Open with Live Server
- ปล่อยหน้าต่าง Terminal เปิดไว้ระหว่างใช้งาน (ปิด = เว็บหยุด)

## 4. ต้องเปิด URL ใด
- Simulator: **http://localhost:8000/simulator.html**
- Dashboard: http://localhost:8000/ → เมนู **3D Simulator** (หรือปุ่ม “เปิด 3D Simulator ↗” มุมขวาของแผนที่ 3 มิติ)

ใช้ Chrome หรือ Edge รุ่นใหม่ และเปิด Hardware acceleration (Settings → System) เพื่อให้ WebGL ใช้การ์ดจอ

เข้าสู่ระบบด้วยบัญชี Firebase เดิม:
- role `requester` → ดูข้อมูล + ส่งคำสั่ง
- role `viewer` → ดูอย่างเดียว (ปุ่มคำสั่งถูกปิด)

ถ้าเข้าสู่ระบบที่ Dashboard แล้ว หน้า Simulator จะเข้าให้อัตโนมัติ (ใช้ session เดียวกัน)

## 5. ต้องเปิด MIT App Inventor อย่างไร
1. เปิด https://ai2.appinventor.mit.edu → Import `VoltCityEngineScreens_v2.aia` (หรือ `VoltCityEngine.aia`) — **ไม่ต้องแก้ไฟล์ MIT สำหรับ Simulator นี้**
2. รันด้วย AI Companion หรือ Build APK แล้วติดตั้งบนมือถือ Android
3. ในแอป: ใส่อีเมล/รหัสผ่านของบัญชี **processor** → กด Connect
4. รอจนแอปแสดงสถานะออนไลน์ (heartbeat ทุก 5 วินาที)

หมายเหตุ: ถ้าใช้ AI Companion กับเวอร์ชันหลายหน้าจอ เครื่องยนต์จำลองทำงานเฉพาะตอนอยู่หน้า Screen1 ถ้าจะใช้งานจริงแนะนำ Build APK

## 6. ตรวจสอบ Firebase อย่างไร
Firebase Console → Realtime Database → โปรเจกต์ `voltcity-cc219`
- `systemStatus/lastHeartbeatAt` ต้องเปลี่ยนทุก ~5 วินาที และ `processorOnline = true`
- เมื่อกดปุ่มใน Simulator จะเห็นรายการใหม่ใน `commands/` ที่มี `source: "website"`, `status: "pending"` แล้ว MIT เปลี่ยนเป็น `completed` หรือ `rejected`
- ข้อมูลอยู่ที่ root (`stations`, `connectors`, `vehicles`, `simulation`, …) ไม่มี node `state/` — Simulator อ่านตามโครงสร้างจริงนี้

## 7. ตรวจสอบว่า Simulator ได้รับ State อย่างไร
ดูแถบบนของหน้า Simulator

| จุดที่ดู | ปกติ | ถ้าไม่ปกติ |
|---|---|---|
| Firebase | 🟢 Connected | 🔴 Disconnected / Reconnecting → ตรวจอินเทอร์เน็ต |
| MIT Engine | 🟢 Online | 🟡 Waiting = ยังไม่เคยเห็น heartbeat · 🔴 Offline = heartbeat เก่ากว่า 12 วินาที |
| Simulation time | เดินเมื่อ RUNNING | ค้างที่ PAUSED/STOPPED → กด Start |
| ปุ่ม ⚠ | ไม่แสดง | กดดูรายการข้อมูลที่ผิดปกติ (เช่น Missing Station, Invalid Vehicle Position) |

ทดสอบเร็ว:
1. กด **▶ Start** → ข้อความล่างขวาแสดง “✓ RESUME_SIMULATION” และป้ายเปลี่ยนเป็น RUNNING
2. คลิกหัวชาร์จที่ว่าง (สีเขียว) → เลือกรถ → **เชื่อมต่อรถ** → รถจะขับออกจาก EV Hub ไปเข้าช่องชาร์จนั้น
3. กด **เริ่มชาร์จ** → หัวชาร์จเป็นสี Cyan กระพริบ สายชาร์จมีแสงวิ่ง และ SOC ในแผงรถเพิ่มขึ้นตาม MIT

## ปัญหาที่พบบ่อย

| อาการ | สาเหตุ / วิธีแก้ |
|---|---|
| “โหลดโมดูล 3D ไม่สำเร็จ” | ไม่มีอินเทอร์เน็ต หรือเปิดแบบ `file://` → เปิดผ่าน `python -m http.server` |
| “WebGL Unavailable” | เบราว์เซอร์/การ์ดจอไม่รองรับ → ใช้ Chrome/Edge และเปิด Hardware acceleration |
| “ยังไม่ได้ตั้งค่า Firebase” | `firebase-config.js` ยังเป็นค่าตัวอย่าง → ใช้ไฟล์เดิมของโปรเจกต์ |
| Waiting for Engine ตลอด | แอป MIT ยังไม่ได้ Connect หรือไม่ได้อยู่หน้า Screen1 (Companion) |
| รถไม่ขยับ | MIT Offline (รถจะหยุดจนกว่ายืนยันสถานะได้) หรือยังไม่มีคำสั่งที่เปลี่ยนสถานะรถ |
| กดปุ่มคำสั่งไม่ได้ | บัญชีเป็น `viewer` — ต้องใช้ `requester` |
| กระตุก | เปลี่ยน Quality เป็น **L** (ปุ่ม L/M/H ในแถบเครื่องมือขวา) |
