# ชุดทดสอบอัตโนมัติ (สำหรับผู้ที่ต้องการรันซ้ำ)
- ต้องมี Node.js, Google Chrome และ `npm i puppeteer-core three@0.180.0` (แก้ path ใน `lib.js` ให้ตรงเครื่อง)
- `node server.js <path/to/website> 8123` แล้วรัน `node test_full.js`, `node test_cam.js`, `node test_dash.js`, `node test_panel.js`, `node test_traffic.js`
- `mock/` คือ Firebase SDK จำลองและ MIT engine จำลอง (ใช้เฉพาะการทดสอบ ไม่เชื่อมต่อ Firebase จริง)
- รหัสผ่านใน `lib.js` เป็นบัญชีทดสอบของ mock เท่านั้น ไม่ใช่บัญชีจริง
