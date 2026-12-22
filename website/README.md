# VoltCity Website

เว็บไซต์ Three.js Digital Twin แบบ Static สำหรับเผยแพร่ด้วย GitHub Pages

## ตั้งค่า
1. เปิดไฟล์ `firebase-config.js` ที่เตรียมไว้ในโฟลเดอร์ `website/` (หรือคัดลอก `firebase-config.example.js` ทับ)
2. นำ Web App config จาก Firebase Console มาเติมให้ครบ โดยใช้ `databaseURL` ตามที่ Console แสดงจริง
3. ต้อง commit `firebase-config.js` ขึ้น repository เพื่อให้ GitHub Pages โหลดได้; Firebase Web API key เป็น project config ไม่ใช่ database password แต่ห้ามใส่ service-account key หรือ database secret
4. เปิดเว็บผ่าน local static server เช่น VS Code Live Server หรือ `python -m http.server 8000` ในโฟลเดอร์ `website/`
5. เปิด `http://localhost:8000`

## Dependencies
- Three.js `0.180.0` จาก jsDelivr ES module CDN
- Firebase Web SDK `11.10.0` จาก Google CDN

เวอร์ชันถูก pin ไว้เพื่อให้ build มีความคงที่ หากอัปเกรด ให้ทดสอบ authentication, database listeners และ rendering ก่อนเผยแพร่

## ขอบเขตการทำงาน
- อ่าน `stations`, `connectors`, `vehicles`, `simulation`, `energyManagement`, `alerts`, `logs`, `settings`, `systemStatus`
- ส่งข้อมูลคำขอใหม่เท่านั้นไปที่ `commands/{pushId}`
- ไม่มีฟังก์ชันคำนวณ SOC, kWh, power allocation หรือเปลี่ยนสถานะหลักของ simulation
- การตอบรับ/ปฏิเสธคำขอถูกอ่านจาก command record รายตัว โดยต้องเป็นเจ้าของคำขอหรือ processor

## บัญชีเว็บไซต์
กำหนด role เป็น `requester` เพื่อดูข้อมูลและส่งคำขอ หรือ `viewer` เพื่อดูอย่างเดียว ใน `/access/{uid}/role` ผ่าน Firebase Console

## GitHub Pages

ในแพ็กเกจมี workflow `.github/workflows/pages.yml` ที่ deploy เนื้อหาใน `website/` โดยตรง ให้ push ไป branch `main`, เปิด Settings > Pages และเลือก GitHub Actions เป็น Build and deployment source จากนั้น workflow จะ publish เมื่อมีการเปลี่ยนไฟล์ website.

## 3D Simulator (หน้าใหม่)
- เปิดจากเมนู **3D Simulator** ในแถบซ้ายของ Dashboard หรือไปที่ `http://localhost:8000/simulator.html`
- ใช้ Firebase project, บัญชี และ role เดิม (เข้าสู่ระบบครั้งเดียวใช้ได้ทั้งสองหน้า)
- อ่านข้อมูลจาก node เดิมที่ root (`stations`, `connectors`, `vehicles`, `simulation`, `energyManagement`, `systemStatus`, `alerts`) และส่งคำขอไปที่ `commands/{pushId}` ในรูปแบบเดิมเท่านั้น
- โค้ดอยู่ใน `simulator.html`, `simulator.css`, `js/sim/*.js` — หน้า Dashboard เดิม (`index.html`, `js/main.js`, `js/city3d.js`) ยังทำงานเหมือนเดิม
- เอกสาร: `docs/SIMULATOR_SETUP_TH.md`, `docs/SIMULATOR_CONTROLS_TH.md`, `docs/SIMULATOR_DATA_CONTRACT_TH.md`, `docs/CHANGED_FILES_TH.md`, `docs/SIMULATOR_TEST_REPORT_TH.md`
- ระยะนี้ใช้งานบนเครื่องผ่าน local server เท่านั้น (ยังไม่ขึ้น public hosting)
