# Test Report — VoltCity 3D Simulator

วันที่ทดสอบ: 2026-12-20

## สภาพแวดล้อมการทดสอบ (อ่านก่อน)
- ทดสอบใน **Google Chrome แบบ headless** บนเครื่อง Linux ที่ **ไม่มีการ์ดจอ** (WebGL ผ่าน SwiftShader ซึ่งเป็นตัวเรนเดอร์แบบซอฟต์แวร์) ได้ประมาณ 2–3 fps จึงใช้วัดความถูกต้องได้ แต่ **ใช้วัดความลื่นไม่ได้**
- ใช้ **mock Firebase** ที่จำลอง API ชุดเดียวกับที่เว็บใช้ (Auth, onValue, get, push, set, `.info/connected`) และบังคับกฎการเขียน `commands` ตาม Security Rules จริง (ต้องเป็น requester, `ownerUid` ต้องตรงกับผู้ใช้, `status` ต้องเป็น pending, `source` ต้องเป็น website และต้องมีครบทุก field)
- ใช้ **mock MIT engine** แบบย่อในเบราว์เซอร์ ทำหน้าที่ส่ง heartbeat, รับคำสั่ง, เชื่อมรถ, ชาร์จ, ปล่อยรถ และจัดคิว ตาม schema จริง (ข้อมูลเริ่มต้นจาก `seed-data.json`) เพื่อทดสอบว่าเว็บตอบสนองต่อสถานะได้ถูกต้อง **ตัวนี้ไม่ใช่แอป MIT จริง**
- ช่อง “ผล (mock)” คือผลที่วัดได้จริงในสภาพแวดล้อมนี้ ส่วนช่อง “ผลกับระบบจริง” = **NOT TESTED** สำหรับทุกข้อที่ต้องใช้ Firebase project `voltcity-cc219` จริงหรือแอป MIT บนมือถือจริง เพราะไม่สามารถเข้าถึงได้จากสภาพแวดล้อมนี้
- ไม่ได้เชื่อมต่อหรือเขียนข้อมูลใด ๆ ลง Firebase จริง

**สรุป (ผล mock):** PASS 69 · FAIL 0 · NOT TESTED 1

## CAMERA

| รายการ | ผล (mock) | ผลกับระบบจริง | รายละเอียด |
|---|---|---|---|
| หมุนกล้องได้ | **PASS** | — (ไม่ขึ้นกับระบบจริง) | camera moved 71.7 m around target, distance 198→198 m |
| ซูมได้ | **PASS** | — (ไม่ขึ้นกับระบบจริง) | distance 198→113 m |
| แพนได้ | **PASS** | — (ไม่ขึ้นกับระบบจริง) | target moved 12.2 m |
| Free Camera ใช้ได้ | **PASS** | — (ไม่ขึ้นกับระบบจริง) | mode free, W moved 14.0 m, mouse yaw Δ -0.25 rad |
| Follow Vehicle ใช้ได้ | **PASS** | — (ไม่ขึ้นกับระบบจริง) | 14.3 m, 14.0 m, 14.0 m, 14.0 m, 13.9 m, 13.9 m |
| Station Camera ใช้ได้ | **PASS** | — (ไม่ขึ้นกับระบบจริง) | 42.3 m from ST004, looking at it (target off by 1.5 m), then orbit |
| Top View ใช้ได้ | **PASS** | — (ไม่ขึ้นกับระบบจริง) | height 260 m, look -1.000 |
| Reset Camera ใช้ได้ | **PASS** | — (ไม่ขึ้นกับระบบจริง) | pos -36,118,150 target -4,0,-6 |
| (เพิ่ม) Ground view ชนอาคารแล้วไม่ทะลุ | **PASS** | — (ไม่ขึ้นกับระบบจริง) | eye height 1.70 m, stopped 0.45 m from the facade, inside: false |
| (เพิ่ม) ปรับความเร็วกล้องได้ | **PASS** | — (ไม่ขึ้นกับระบบจริง) | 14.0 m (×1) → 42.0 m (×3) |
| (เพิ่ม) Orbit ไม่ลงใต้พื้น | **PASS** | — (ไม่ขึ้นกับระบบจริง) | tilted from 118 m to 19.9 m above ground, stopped at polar 84.2° (limit 84.2°) |
| (เพิ่ม) Free camera ขึ้น/ลง Q/E | **PASS** | — (ไม่ขึ้นกับระบบจริง) | y 68.0→76.4 |

## CITY

| รายการ | ผล (mock) | ผลกับระบบจริง | รายละเอียด |
|---|---|---|---|
| ถนนเชื่อมต่อกัน | **PASS** | — (ไม่ขึ้นกับระบบจริง) | 41/41 road nodes reachable |
| ทางแยกถูกต้อง | **PASS** | — (ไม่ขึ้นกับระบบจริง) | 15 intersections, all 4-way |
| โมเดลอาคารไม่บังเส้นทาง | **PASS** | — (ไม่ขึ้นกับระบบจริง) | 0 buildings overlap a road |
| รถไม่ทะลุอาคาร (ทุกเส้นทางที่เป็นไปได้) | **PASS** | — (ไม่ขึ้นกับระบบจริง) | 792 routes checked, 0 building hits, 0 off-road samples  |
| รถไม่ทะลุอาคาร (ตรวจตำแหน่งขณะวิ่งจริง) | **PASS** | — (ไม่ขึ้นกับระบบจริง) | 7351 position samples, 0 violations  |
| (เพิ่ม) เส้นทางไม่ขาดตอน | **PASS** | — (ไม่ขึ้นกับระบบจริง) | 0 gaps > 1.3 m |
| สถานีทั้ง 6 แห่งปรากฏครบ | **PASS** | — (ไม่ขึ้นกับระบบจริง) | 6 stations |
| Connector 12 หัวปรากฏครบ | **PASS** | — (ไม่ขึ้นกับระบบจริง) | 12 connectors |

## VEHICLES

| รายการ | ผล (mock) | ผลกับระบบจริง | รายละเอียด |
|---|---|---|---|
| โมเดลรถแสดงผลได้ | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | HOME1,HOME2,HOME3,HOME4,HOME5 |
| รถเคลื่อนที่ตามถนน | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | 99 samples, 29 on road, max 7.3 m/s |
| รถเลี้ยวได้ | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | heading change 540° |
| รถชะลอและหยุดได้ | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | accelerate true, decelerate true, stops on road 1 |
| รถเข้าคิวได้ | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง |  |
| รถเข้าสถานีได้ / เข้าช่องชาร์จได้ | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | distance 0.012 m, heading error 0.0° |
| (เพิ่ม) รถจากคิวเข้าหัวชาร์จเมื่อ MIT dispatch | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | QUEUE1 → CN001 |
| รถออกจากสถานีได้ | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | CN003 → HOME2 |
| ข้อมูลรถตรงกับ Firebase | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | name/model/battery/connector |
| (เพิ่ม) ล้อหมุนขณะเคลื่อนที่ | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | wheel angle Δ -192.6 rad |
| (เพิ่ม) รถสัญจรวิ่งตามถนนเมื่อ RUNNING | **PASS** | — (ไม่ขึ้นกับระบบจริง) | 4/4 cars moved > 5 m in 60 s wall-clock (≈2–3 fps); distances 94, 69, 69, 97 m; off-road samples 0 |
| (เพิ่ม) รถสัญจรหยุดเมื่อไม่ RUNNING | **PASS** | — (ไม่ขึ้นกับระบบจริง) | 4 cars, simulation stopped |
| (เพิ่ม) รถสัญจรไม่ติดค้าง | **PASS** | — (ไม่ขึ้นกับระบบจริง) | longest standstill 1.3 s wall-clock (stop signs, following) |

## CHARGING

| รายการ | ผล (mock) | ผลกับระบบจริง | รายละเอียด |
|---|---|---|---|
| สถานะหัวชาร์จตรงกับ Firebase | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | color #2ff3ff, cable flow 1.4 |
| รถชาร์จตามสถานะจริง | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | port glow 1.30 |
| (เพิ่ม) สายชาร์จเสียบเมื่อ connected และรถถึงช่อง | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง |  |
| SOC แสดงถูกต้อง | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | 62.8% vs 62.84%, 63.7% vs 63.66%, 64.5% vs 64.48% |
| Energy Delivered แสดงถูกต้อง | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | 1.5 vs 1.5000 kWh, 2.167 vs 2.1667 kWh, 2.833 vs 2.8333 kWh |
| (เพิ่ม) Current power แสดงถูกต้อง | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | 60 vs 60 kW, 60 vs 60 kW, 60 vs 60 kW |
| (เพิ่ม) ค่าเปลี่ยนตาม MIT ระหว่างชาร์จ | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | 62.84% → 64.48% |
| (เพิ่ม) ถึง Target SOC → หัวชาร์จกลับเป็น Available | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | connector idle → Available, cable holstered |
| เมื่อชาร์จเสร็จรถออกได้ | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง |  |
| (เพิ่ม) Faulted = แดง / Offline = เทา | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | faulted / 16731486 |

## INTEGRATION

| รายการ | ผล (mock) | ผลกับระบบจริง | รายละเอียด |
|---|---|---|---|
| MIT Engine Online | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | Online |
| Firebase Connected | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง |  |
| Authentication ผ่าน | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | requester |
| (เพิ่ม) Authentication Failed แสดงข้อความ | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | อีเมลหรือรหัสผ่านไม่ถูกต้อง (Authentication Failed) |
| Website ส่ง Command ได้ | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | {"type":"RESUME_SIMULATION","source":"website","payload":{"noArgs":true}} |
| MIT รับ Command / ประมวลผลได้ → Website แสดง State ล่าสุด | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | badge RUNNING, command completed |
| (เพิ่ม) SET_SPEED / SET_SCENARIO | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | speed ×10, scenario HIGH_DEMAND |
| Reconnect ทำงาน (MIT กลับมา) | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง |  |
| Reconnect ทำงาน (Firebase หลุด/กลับมา) | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | Reconnecting… → Connected |
| ไม่เกิดการประมวลผล Command ซ้ำ (ฝั่งเว็บไม่ส่งซ้ำ) | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | 1 command(s) from a double click |
| (เพิ่ม) MIT Offline → หยุดการเคลื่อนไหว | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | moved 0.000 m while offline (was moving: true) |
| (เพิ่ม) เว็บเขียนเฉพาะ /commands | **PASS** | — (ไม่ขึ้นกับระบบจริง) | 3 web writes, all under /commands |
| (เพิ่ม) role viewer ส่งคำสั่งไม่ได้ | **PASS** | NOT TESTED · ต้องทดสอบกับ MIT + Firebase จริง | buttons disabled: true |

## ERROR HANDLING

| รายการ | ผล (mock) | ผลกับระบบจริง | รายละเอียด |
|---|---|---|---|
| Missing Station | **PASS** | — (ไม่ขึ้นกับระบบจริง) | Missing Station: ST006 ไม่มีใน /stations — โมเดลแสดงสถานะ No data |
| Invalid Vehicle Position / Connector Not Found | **PASS** | — (ไม่ขึ้นกับระบบจริง) | Invalid Vehicle Position: EV005 ระบุ connectorId "CN099" ซึ่งไม่มีในเมือง (Connector Not Found) · หยุดการเคลื่อนไหวของรถคันนี้ |

## PERFORMANCE

| รายการ | ผล (mock) | ผลกับระบบจริง | รายละเอียด |
|---|---|---|---|
| โหลดโมเดลได้ | **PASS** | — (ไม่ขึ้นกับระบบจริง) | 12 connectors |
| ไม่มี Runtime Error ที่ขัดขวางการใช้งาน | **PASS** | — (ไม่ขึ้นกับระบบจริง) | no console errors |
| FPS เหมาะสมกับอุปกรณ์ทดสอบ | **NOT TESTED** | NOT TESTED · ต้องวัดบนคอมพิวเตอร์จริงที่มีการ์ดจอ | 2 fps, 332 draw calls, 185k triangles — ต้องวัดบนเครื่องจริง |
| ไม่มี Memory Leak ที่ตรวจพบ | **PASS** | — (ไม่ขึ้นกับระบบจริง) | geometries 287→287, textures 118→118, heap 27→24 MB |
| Camera ไม่ค้าง | **PASS** | — (ไม่ขึ้นกับระบบจริง) | all modes responded within the waits above |
| UI ไม่ขัดขวางการควบคุม | **PASS** | — (ไม่ขึ้นกับระบบจริง) | scene |
| (เพิ่ม) Quality L/M/H และ Day/Night | **PASS** | — (ไม่ขึ้นกับระบบจริง) | 0 errors |

## DASHBOARD เดิม

| รายการ | ผล (mock) | ผลกับระบบจริง | รายละเอียด |
|---|---|---|---|
| Dashboard เดิมโหลดและแสดงข้อมูลได้ | **PASS** | — (ไม่ขึ้นกับระบบจริง) | 6 station cards, power "0.0 kW" |
| เมนูเดิมทั้ง 6 หน้ายังใช้งานได้ | **PASS** | — (ไม่ขึ้นกับระบบจริง) | dashboard, stations, energy, vehicles, logs, scenario |
| มีเมนู 3D Simulator | **PASS** | — (ไม่ขึ้นกับระบบจริง) |  |
| เปิด Simulator จากเมนูโดยไม่ต้อง login ซ้ำ | **PASS** | — (ไม่ขึ้นกับระบบจริง) | no second login needed |
| ไม่มี error บน Dashboard | **PASS** | — (ไม่ขึ้นกับระบบจริง) |  |

## รายการที่ยังไม่ได้ทดสอบกับระบบจริง (ต้องทำบนเครื่องของคุณ)
1. เปิด `simulator.html` ผ่าน local server แล้ว login ด้วยบัญชีจริง → ตรวจว่า Firebase = Connected
2. เปิดแอป MIT (processor) แล้ว Connect → ตรวจว่า MIT Engine = Online ภายใน 5–10 วินาที
3. กด Start / Pause / Speed / Scenario → ดูใน Firebase Console ว่า command เปลี่ยนเป็น `completed`
4. เชื่อมรถกับหัวชาร์จแล้วเริ่มชาร์จ → รถขับเข้าช่อง สีหัวชาร์จเป็น Cyan และ SOC ตรงกับแอป MIT
5. ปิดแอป MIT → ภายใน ~12 วินาทีต้องขึ้น Engine Offline และรถหยุด
6. ดูตัวเลข fps ที่แถบเครื่องมือขวา (คาดว่าเครื่องที่มีการ์ดจอทั่วไปจะได้ 30–60 fps ที่ Medium · ถ้ากระตุกให้ใช้ L) — **ยังไม่ได้วัดจริง**

## ตัวเลขประกอบ
- Draw calls 329 (Low) / 369 (Medium) ครั้งต่อเฟรม, 136k / 192k triangles · อาคาร 100 หลัง, ต้นไม้ 363 ต้น, เสาไฟ 133 ต้น (ใช้ InstancedMesh และรวม geometry ตาม material)
- เส้นทางที่ตรวจแบบคงที่: ทุกคู่ช่องจอด/คิว/หัวชาร์จ (22×21) + เส้นทางรถสัญจรทุกคู่ขอบเมือง (16×15) = 792 เส้นทาง

## หมายเหตุ: ข้อที่ FAIL ในรอบทดสอบรวม แล้วทดสอบซ้ำแบบแยก
- รถสัญจรทั่วไปวิ่งตามถนนเมื่อ Simulation RUNNING: 2/4 moved
- Energy Delivered แสดงถูกต้อง: panel 0.417 vs Firebase 0.500 kWh

สาเหตุ: ชุดทดสอบรวมอ่านค่าบนแผงกับค่าใน Firebase พร้อมกัน ขณะที่ mock MIT อัปเดตทุก 0.5 วินาที และหน้าเว็บ headless เรนเดอร์ได้เพียง ~2 fps ค่าบนแผงจึงช้ากว่า 1 tick พอดี (0.417 → 0.500 kWh = 1 tick) ส่วนรถสัญจรถูกนับในช่วงเวลาเพียง 3 วินาทีซึ่งมีรถจอดที่ป้ายหยุดพอดี จึงทดสอบซ้ำแบบไม่มี race คือหยุด mock MIT ชั่วคราวก่อนเทียบค่า และติดตามรถสัญจร 60 วินาที ผลซ้ำผ่านทั้งหมด (ตามตารางด้านบน) โค้ดหน้าเว็บไม่ได้แก้ระหว่างรอบรวมกับรอบซ้ำ
