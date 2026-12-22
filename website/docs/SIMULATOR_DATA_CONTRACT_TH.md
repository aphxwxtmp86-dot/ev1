# Data Contract — VoltCity 3D Simulator ↔ Firebase ↔ MIT

## หลักการ
- **MIT App Inventor = Main Simulation Engine** คำนวณเวลา Simulation, สถานะรถ/หัวชาร์จ/สถานี, SOC, พลังงาน, การจัดสรรกำลังไฟ, Scenario, คิว
- **Simulator (เว็บ) = แสดงผลอย่างเดียว** อ่านข้อมูลด้วย realtime listener และเขียนได้ที่ `commands/{pushId}` เท่านั้น
- Firebase project เดิม `voltcity-cc219` · Authentication และ Role เดิม · ไม่แก้ Security Rules · ไม่เพิ่ม path ใหม่

## โครงสร้าง path จริง
คำสั่งที่แนบมาอ้างถึง `state/stations` และ path อื่นใต้ `state/` แต่จากไฟล์ `seed-data.json`, ภาพ Firebase Console, Dashboard เดิม และ MIT ข้อมูลจริงอยู่ที่ **root** ดังนั้น Simulator จึงใช้ path ที่ root ตามระบบจริง และไม่มีการย้าย path

| Path | อ่าน/เขียน | ผู้เขียน | Simulator ใช้ทำอะไร |
|---|---|---|---|
| `access/{uid}` | อ่าน 1 ครั้งตอน login | ผู้ดูแล | ตรวจ role (`viewer` / `requester` / `processor`) |
| `stations` | listener | MIT | ชื่อป้ายสถานี, สถานะ, กำลังไฟปัจจุบัน/สูงสุด |
| `connectors` | listener | MIT | สีสถานะหัวชาร์จ, รถที่เชื่อม, กำลังไฟ, พลังงานรอบชาร์จ |
| `vehicles` | listener | MIT | ปลายทางของรถ 3D, SOC, พลังงาน, แผงข้อมูลรถ |
| `simulation` | listener | MIT | เวลา, RUNNING/PAUSED/STOPPED, scenario, speed, tick |
| `energyManagement` | listener | MIT | City load / usable / total energy |
| `systemStatus` | listener | MIT | heartbeat → MIT Online/Offline/Waiting |
| `alerts` | listener | MIT | รายการแจ้งเตือนในแถบซ้าย |
| `commands/{pushId}` | **เขียน** (สร้างใหม่) + อ่านรายการของตัวเอง | เว็บ (requester) → MIT อัปเดตผล | ส่งคำขอ |
| `.info/connected`, `.info/serverTimeOffset` | listener | Firebase SDK | สถานะการเชื่อมต่อ และชดเชยเวลานาฬิกาเครื่อง |

ไม่อ่าน `logs` และ `settings` (ไม่จำเป็นสำหรับหน้านี้ จึงลดข้อมูลที่ดาวน์โหลด) และไม่มีการโหลดฐานข้อมูลทั้งก้อนหรือส่ง HTTP request ในทุกเฟรม: ข้อมูลเข้ามาผ่าน listener แล้วเก็บในหน่วยความจำ ส่วน Render Loop, การเคลื่อนรถ, กล้อง และการอัปเดต UI (ทุก 150 ms / 1 s) แยกจากกัน

## Field ที่ใช้

### `connectors/{CN001…CN012}`
`stationId`, `status` (`idle`/`connected`/`charging`/`fault`/`offline`), `vehicleId`, `maxPowerKW`, `allocatedPowerKW`, `sessionEnergyKWh`, `targetSocPercent`

### `vehicles/{id}`
`name`, `model`, `batteryCapacityKWh`, `socPercent`, `maxChargePowerKW`, `status` (`parked`/`waiting`/`connected`/`charging`/`complete`), `connectorId`, `energyDeliveredKWh`

### `stations/{ST001…ST006}`
`name`, `status`, `maxPowerKW`, `allocatedPowerKW`

### `simulation`
`running`, `paused`, `status`, `simTimeMs`, `tick`, `scenario`, `speedMultiplier`

### `systemStatus`
`processorOnline`, `lastHeartbeatAt` (server timestamp)

กติกา MIT Online: `processorOnline == true` และ `(เวลาเครื่อง + serverTimeOffset) − lastHeartbeatAt < 12 วินาที` (MIT ส่ง heartbeat ทุก 5 วินาที) ถ้าไม่เคยมี heartbeat ให้แสดง “Waiting for Engine”

## ตำแหน่งรถ: MIT กำหนด “ตำแหน่งเชิงตรรกะ” แล้วเว็บแปลงเป็นจุดในเมือง
ตรวจแล้วว่าระบบเดิม **ไม่มี field พิกัดหรือเส้นทางรถ** ใน Firebase (seed และ MIT ไม่มี x/z หรือ route ของรถ) ดังนั้นตำแหน่งของรถจึงได้มาจากสถานะที่ MIT ประมวลผลแล้ว:

| เงื่อนไขจาก Firebase (ตามลำดับ) | ตำแหน่งในเมือง |
|---|---|
| `connectorId` ไม่ว่าง และเป็นหัวที่มีจริง (CN001–CN012) | ช่องจอดหน้าหัวชาร์จนั้น |
| `connectorId` ไม่ว่าง แต่ไม่พบในเมือง | **ไม่ขยับรถ** + เตือน Invalid Vehicle Position / Connector Not Found |
| `status` เป็น `connected`/`charging` แต่ไม่มี `connectorId` | **ไม่ขยับรถ** + เตือน Invalid Vehicle Position |
| `status = waiting` | ช่องคิว Q (เรียงตาม `queuePosition` ถ้ามี ไม่มีจึงเรียงตามรหัสรถ) |
| อื่น ๆ (`parked`, `complete`) | ช่องจอดประจำ P (เรียงตามรหัสรถ: EV001 → P1 …) |

เมื่อตำแหน่งเชิงตรรกะเปลี่ยน เว็บจะสร้างเส้นทางบน Road Network (waypoint graph, Dijkstra, ขับชิดซ้าย, โค้งเลี้ยวนุ่ม, หยุดที่ทางแยก, ถอยออกจากช่อง) แล้วเล่นภาพเคลื่อนไหวไปยังจุดใหม่ ภาพนี้ **ไม่ใช่หลักฐาน** ว่ารถถึงหรือชาร์จเสร็จ สถานะทุกอย่างยึดตาม Firebase:
- สีหัวชาร์จเปลี่ยนตาม Firebase ทันที แม้ภาพรถยังขับไม่ถึง (แผงรถแสดงหมายเหตุ “ภาพรถยังเคลื่อนเข้าช่องจอด”)
- สายชาร์จจะเสียบ และช่องชาร์จรถจะเรืองแสง เฉพาะเมื่อ Firebase ระบุ connected/charging **และ** รถจอดถึงช่องแล้ว
- MIT Offline → หยุดการเคลื่อนไหวของรถในระบบทั้งหมด

## คำสั่งที่ Simulator ส่ง (รูปแบบเดียวกับ Dashboard)
```json
commands/{pushId} = {
  "type": "SET_SCENARIO",
  "payload": { "scenario": "high_demand" },
  "status": "pending",
  "ownerUid": "<auth.uid>",
  "requestedAt": 1767000000000,
  "source": "website"
}
```
คำสั่งที่ไม่มีพารามิเตอร์จะส่ง `payload: {"noArgs": true}` (Firebase ไม่เก็บ object ว่าง และ rules กำหนดให้ต้องมี payload) ส่วน MIT ไม่สนใจ field นี้

| type | payload |
|---|---|
| `RESUME_SIMULATION` (Start/Resume), `PAUSE_SIMULATION`, `STOP_SIMULATION`, `RESET_SIMULATION` | `{noArgs:true}` |
| `SET_SPEED` | `{speedMultiplier: 1 \| 10 \| 60 \| 300}` |
| `SET_SCENARIO` | `{scenario: "normal" \| "high_demand" \| "grid_conservation"}` |
| `CONNECT_VEHICLE` | `{vehicleId, connectorId}` |
| `START_CHARGING`, `STOP_CHARGING` | `{connectorId}` |

ทุก type อยู่ในรายการที่ MIT เวอร์ชันปัจจุบันรับจากเว็บ **จึงไม่ต้องแก้ MIT และไม่มีไฟล์ .aia ใหม่ในรอบนี้**

## ส่วนขยายแบบ Additive (ทางเลือก ยังไม่ได้เพิ่มใน MIT)
Simulator อ่าน field เหล่านี้ไว้แล้ว **ถ้ามี** ถ้าไม่มีก็ทำงานได้ปกติ ไม่ต้องแก้ Rules (processor เขียนได้อยู่แล้ว) และไม่ทับ field เดิม

| Field (เพิ่มใหม่) | ผู้เขียน | ผลใน Simulator |
|---|---|---|
| `vehicles/{id}/queuePosition` (1,2,3… และ 0 = ไม่อยู่ในคิว) | MIT ทุกครั้งที่ QUEUE เปลี่ยน | จัดลำดับช่องคิว Q ตรงกับคิวจริงของ MIT |
| `connectors/{id}/sessionStartSimMs` (simTimeMs ตอนเริ่มชาร์จ) | MIT ใน StartCharging | แสดง Session Duration ในแผงหัวชาร์จ (ตอนนี้แสดง “—”) |

ถ้าต้องการให้ MIT รับผิดชอบเวลาเดินทางของรถด้วย (เช่น รถใช้เวลาวิ่งก่อนเชื่อมหัวชาร์จ) สามารถเพิ่ม `vehicles/{id}/route = {from, to, progress 0–1}` แบบ additive แล้วให้เว็บใช้ `progress` แทนการเล่นภาพเอง ซึ่งต้องเพิ่ม Blocks ใน MIT และทดสอบใหม่ จึงยังไม่ได้ทำในรอบนี้
