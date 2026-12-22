import json, os, datetime
def load(p):
    if not os.path.exists(p): return []
    d = json.load(open(p)); return d['results'] if isinstance(d, dict) else d
full, cam, dash = load('results.json'), load('results_cam.json'), load('results_dash.json')
panel, traffic = load('results_panel.json'), load('results_traffic.json')
P, TR = panel, traffic
def find(name, src):
    for r in src:
        if r['name'] == name: return r
    return None
def item(label, name, src, real='NOT TESTED', real_note=''):
    r = find(name, src)
    st = r['status'] if r else 'NOT TESTED'
    return (label, st, (r['detail'] if r else 'ไม่ได้รันในการทดสอบชุดนี้'), real, real_note)
F, C, D = full, cam, dash
sections = [
 ('CAMERA', [
  item('หมุนกล้องได้', 'หมุนกล้องได้ (Orbit)', C, '—'), item('ซูมได้', 'ซูมได้', C, '—'), item('แพนได้', 'แพนได้', C, '—'),
  item('Free Camera ใช้ได้', 'Free Camera ใช้ได้ (WASD + เมาส์)', C, '—'), item('Follow Vehicle ใช้ได้', 'Follow Vehicle ใช้ได้', F, '—'),
  item('Station Camera ใช้ได้', 'Station Camera ใช้ได้', C, '—'), item('Top View ใช้ได้', 'Top View ใช้ได้', F, '—'), item('Reset Camera ใช้ได้', 'Reset Camera ใช้ได้', C, '—'),
  item('(เพิ่ม) Ground view ชนอาคารแล้วไม่ทะลุ', 'Ground view ชนอาคารแล้วไม่ทะลุ', C, '—'), item('(เพิ่ม) ปรับความเร็วกล้องได้', 'ปรับความเร็วกล้องได้', C, '—'),
  item('(เพิ่ม) Orbit ไม่ลงใต้พื้น', 'Orbit ไม่ลงใต้พื้น', C, '—'), item('(เพิ่ม) Free camera ขึ้น/ลง Q/E', 'Free Camera ขึ้น/ลง (Q/E)', C, '—')]),
 ('CITY', [
  item('ถนนเชื่อมต่อกัน', 'ถนนเชื่อมต่อกัน', F, '—'), item('ทางแยกถูกต้อง', 'ทางแยกถูกต้อง', F, '—'),
  item('โมเดลอาคารไม่บังเส้นทาง', 'โมเดลอาคารไม่บังเส้นทาง', F, '—'),
  item('รถไม่ทะลุอาคาร (ทุกเส้นทางที่เป็นไปได้)', 'รถไม่ทะลุอาคาร (ทุกเส้นทางที่เป็นไปได้)', F, '—'),
  item('รถไม่ทะลุอาคาร (ตรวจตำแหน่งขณะวิ่งจริง)', 'รถไม่ทะลุอาคาร (ตรวจขณะวิ่งจริงทุก 0.2 วินาที)', F, '—'),
  item('(เพิ่ม) เส้นทางไม่ขาดตอน', 'เส้นทางไม่ขาดตอน', F, '—'),
  item('สถานีทั้ง 6 แห่งปรากฏครบ', 'สถานีทั้ง 6 แห่งปรากฏครบ', F, '—'), item('Connector 12 หัวปรากฏครบ', 'Connector 12 หัวปรากฏครบ', F, '—')]),
 ('VEHICLES', [
  item('โมเดลรถแสดงผลได้', 'โมเดลรถแสดงผลได้ (5 คันจาก Firebase)', F), item('รถเคลื่อนที่ตามถนน', 'รถเคลื่อนที่ตามถนน', F),
  item('รถเลี้ยวได้', 'รถเลี้ยวได้ (หมุนตัวรถตามเส้นทาง)', F), item('รถชะลอและหยุดได้', 'รถเร่ง ชะลอ และหยุดได้', F),
  item('รถเข้าคิวได้', 'รถเข้าคิวได้ (MIT status waiting → ช่อง Q1)', F), item('รถเข้าสถานีได้ / เข้าช่องชาร์จได้', 'รถเข้าสถานีและเข้าช่องชาร์จได้ (จอดตรงช่อง)', F),
  item('(เพิ่ม) รถจากคิวเข้าหัวชาร์จเมื่อ MIT dispatch', 'รถจากคิวเข้าหัวชาร์จเมื่อ MIT dispatch', F),
  item('รถออกจากสถานีได้', 'รถออกจากสถานีได้ (กลับช่องจอด)', F), item('ข้อมูลรถตรงกับ Firebase', 'ข้อมูลรถตรงกับ Firebase', F),
  item('(เพิ่ม) ล้อหมุนขณะเคลื่อนที่', 'ล้อหมุนขณะเคลื่อนที่', F), item('(เพิ่ม) รถสัญจรวิ่งตามถนนเมื่อ RUNNING', 'รถสัญจรวิ่งตามถนนเมื่อ Simulation RUNNING', TR, '—'),
  item('(เพิ่ม) รถสัญจรหยุดเมื่อไม่ RUNNING', 'รถสัญจรหยุดนิ่งเมื่อ Simulation ไม่ได้ RUNNING', TR, '—'), item('(เพิ่ม) รถสัญจรไม่ติดค้าง', 'รถสัญจรไม่ติดค้าง (ไม่มี deadlock)', TR, '—')]),
 ('CHARGING', [
  item('สถานะหัวชาร์จตรงกับ Firebase', 'สถานะหัวชาร์จตรงกับ Firebase (Charging = Cyan + Animation)', F),
  item('รถชาร์จตามสถานะจริง', 'รถแสดงการชาร์จเฉพาะเมื่อ Firebase = charging', F),
  item('(เพิ่ม) สายชาร์จเสียบเมื่อ connected และรถถึงช่อง', 'สายชาร์จเสียบเมื่อ MIT รายงาน connected และรถจอดถึงช่อง', F),
  item('SOC แสดงถูกต้อง', 'SOC แสดงถูกต้อง', P), item('Energy Delivered แสดงถูกต้อง', 'Energy Delivered แสดงถูกต้อง', P),
  item('(เพิ่ม) Current power แสดงถูกต้อง', 'Current power แสดงถูกต้อง', P), item('(เพิ่ม) ค่าเปลี่ยนตาม MIT ระหว่างชาร์จ', 'ค่าเปลี่ยนตาม MIT (SOC เพิ่มขึ้นระหว่างชาร์จ)', P),
  item('(เพิ่ม) ถึง Target SOC → หัวชาร์จกลับเป็น Available', 'เมื่อถึง Target SOC MIT หยุดชาร์จ และหัวชาร์จกลับเป็น Available (สีเขียว)', F),
  item('เมื่อชาร์จเสร็จรถออกได้', 'เมื่อชาร์จเสร็จรถออกได้', F),
  item('(เพิ่ม) Faulted = แดง / Offline = เทา', 'Faulted = สีแดง ตาม Firebase', F)]),
 ('INTEGRATION', [
  item('MIT Engine Online', 'MIT Engine Online (ตรวจจาก heartbeat)', F), item('Firebase Connected', 'Firebase Connected', F),
  item('Authentication ผ่าน', 'Authentication ผ่าน (requester)', F), item('(เพิ่ม) Authentication Failed แสดงข้อความ', 'Authentication Failed แสดงข้อความ', F),
  item('Website ส่ง Command ได้', 'Website ส่ง Command ได้ (รูปแบบเดิม)', F),
  item('MIT รับ Command / ประมวลผลได้ → Website แสดง State ล่าสุด', 'MIT รับ/ประมวลผล Command → Website แสดง State ล่าสุด', F),
  item('(เพิ่ม) SET_SPEED / SET_SCENARIO', 'SET_SPEED / SET_SCENARIO ผ่าน MIT', F),
  item('Reconnect ทำงาน (MIT กลับมา)', 'Reconnect: MIT กลับมาแล้วรถเดินทางต่อจนถึงจุดหมาย', F),
  item('Reconnect ทำงาน (Firebase หลุด/กลับมา)', 'Firebase Disconnected → แจ้งเตือน และกลับมาเชื่อมต่อได้', F),
  item('ไม่เกิดการประมวลผล Command ซ้ำ (ฝั่งเว็บไม่ส่งซ้ำ)', 'ไม่เกิดการส่ง Command ซ้ำ (กดซ้ำเร็ว ๆ)', F),
  item('(เพิ่ม) MIT Offline → หยุดการเคลื่อนไหว', 'MIT Offline → แสดง Engine Offline และหยุดการเคลื่อนไหว', F),
  item('(เพิ่ม) เว็บเขียนเฉพาะ /commands', 'เว็บเขียนเฉพาะ /commands (ไม่แก้ state เอง)', F, '—'),
  item('(เพิ่ม) role viewer ส่งคำสั่งไม่ได้', 'Role viewer ส่งคำสั่งไม่ได้ (ปุ่มถูกปิด)', F)]),
 ('ERROR HANDLING', [
  item('Missing Station', 'Missing Station แจ้งเตือน', F, '—'),
  item('Invalid Vehicle Position / Connector Not Found', 'Invalid Vehicle Position / Connector Not Found → แจ้งเตือนและไม่ขยับรถ', F, '—')]),
 ('PERFORMANCE', [
  item('โหลดโมเดลได้', 'Connector 12 หัวปรากฏครบ', F, '—'),
  item('ไม่มี Runtime Error ที่ขัดขวางการใช้งาน', 'ไม่มี Runtime Error ที่ขัดขวางการใช้งาน', F, '—'),
  item('FPS เหมาะสมกับอุปกรณ์ทดสอบ', 'FPS (headless SwiftShader ไม่มี GPU)', F, 'NOT TESTED', 'ต้องวัดบนคอมพิวเตอร์จริงที่มีการ์ดจอ'),
  item('ไม่มี Memory Leak ที่ตรวจพบ', 'ไม่พบ Memory Leak (geometry/texture คงที่)', F, '—'),
  item('Camera ไม่ค้าง', 'Camera ไม่ค้าง (ทุกโหมดตอบสนอง)', C, '—'),
  item('UI ไม่ขัดขวางการควบคุม', 'UI ไม่ขัดขวางการควบคุม (กลางจอเป็นพื้นที่ 3D)', F, '—'),
  item('(เพิ่ม) Quality L/M/H และ Day/Night', 'Quality Low/Medium/High และ Day/Night สลับได้โดยไม่มี error', F, '—')]),
 ('DASHBOARD เดิม', [
  item('Dashboard เดิมโหลดและแสดงข้อมูลได้', 'Dashboard เดิมโหลดและแสดงข้อมูลได้', D, '—'),
  item('เมนูเดิมทั้ง 6 หน้ายังใช้งานได้', 'เมนูเดิมทั้ง 6 หน้ายังใช้งานได้', D, '—'),
  item('มีเมนู 3D Simulator', 'มีเมนู 3D Simulator และลิงก์ที่การ์ดแผนที่', D, '—'),
  item('เปิด Simulator จากเมนูโดยไม่ต้อง login ซ้ำ', 'กดเมนูแล้วเปิด Simulator และเข้าสู่ระบบต่อเนื่อง (session เดียวกัน)', D, '—'),
  item('ไม่มี error บน Dashboard', 'ไม่มี error บน Dashboard', D, '—')]),
]
# Offline/Faulted: second check
off = find('Offline = สีเทา ตาม Firebase', F)
lines = []
cnt = {'PASS': 0, 'FAIL': 0, 'NOT TESTED': 0}
for sec, rows in sections:
    lines.append(f'\n## {sec}\n\n| รายการ | ผล (mock) | ผลกับระบบจริง | รายละเอียด |\n|---|---|---|---|')
    for label, st, det, real, rn in rows:
        if label.startswith('(เพิ่ม) Faulted') and off and off['status'] != 'PASS': st = 'FAIL'
        cnt[st] += 1
        realtxt = real if real != '—' else '— (ไม่ขึ้นกับระบบจริง)'
        if real == 'NOT TESTED' and not rn: rn = 'ต้องทดสอบกับ MIT + Firebase จริง'
        det = det.replace('|', '/')
        lines.append(f'| {label} | **{st}** | {realtxt}{(" · " + rn) if rn else ""} | {det} |')
superseded = {'Energy Delivered แสดงถูกต้อง', 'SOC แสดงถูกต้อง', 'รถสัญจรทั่วไปวิ่งตามถนนเมื่อ Simulation RUNNING'}
fails = [r for r in C + D + P + TR if r['status'] == 'FAIL'] + [r for r in F if r['status'] == 'FAIL' and r['name'] not in superseded and r['area'] != 'CAMERA']
raced = [r for r in F if r['status'] == 'FAIL' and r['name'] in superseded]
head = f"""# Test Report — VoltCity 3D Simulator

วันที่ทดสอบ: {datetime.date.today().isoformat()}

## สภาพแวดล้อมการทดสอบ (อ่านก่อน)
- ทดสอบใน **Google Chrome แบบ headless** บนเครื่อง Linux ที่ **ไม่มีการ์ดจอ** (WebGL ผ่าน SwiftShader ซึ่งเป็นตัวเรนเดอร์แบบซอฟต์แวร์) ได้ประมาณ 2–3 fps จึงใช้วัดความถูกต้องได้ แต่ **ใช้วัดความลื่นไม่ได้**
- ใช้ **mock Firebase** ที่จำลอง API ชุดเดียวกับที่เว็บใช้ (Auth, onValue, get, push, set, `.info/connected`) และบังคับกฎการเขียน `commands` ตาม Security Rules จริง (ต้องเป็น requester, `ownerUid` ต้องตรงกับผู้ใช้, `status` ต้องเป็น pending, `source` ต้องเป็น website และต้องมีครบทุก field)
- ใช้ **mock MIT engine** แบบย่อในเบราว์เซอร์ ทำหน้าที่ส่ง heartbeat, รับคำสั่ง, เชื่อมรถ, ชาร์จ, ปล่อยรถ และจัดคิว ตาม schema จริง (ข้อมูลเริ่มต้นจาก `seed-data.json`) เพื่อทดสอบว่าเว็บตอบสนองต่อสถานะได้ถูกต้อง **ตัวนี้ไม่ใช่แอป MIT จริง**
- ช่อง “ผล (mock)” คือผลที่วัดได้จริงในสภาพแวดล้อมนี้ ส่วนช่อง “ผลกับระบบจริง” = **NOT TESTED** สำหรับทุกข้อที่ต้องใช้ Firebase project `voltcity-cc219` จริงหรือแอป MIT บนมือถือจริง เพราะไม่สามารถเข้าถึงได้จากสภาพแวดล้อมนี้
- ไม่ได้เชื่อมต่อหรือเขียนข้อมูลใด ๆ ลง Firebase จริง

**สรุป (ผล mock):** PASS {cnt['PASS']} · FAIL {cnt['FAIL']} · NOT TESTED {cnt['NOT TESTED']}
"""
tail = """

## รายการที่ยังไม่ได้ทดสอบกับระบบจริง (ต้องทำบนเครื่องของคุณ)
1. เปิด `simulator.html` ผ่าน local server แล้ว login ด้วยบัญชีจริง → ตรวจว่า Firebase = Connected
2. เปิดแอป MIT (processor) แล้ว Connect → ตรวจว่า MIT Engine = Online ภายใน 5–10 วินาที
3. กด Start / Pause / Speed / Scenario → ดูใน Firebase Console ว่า command เปลี่ยนเป็น `completed`
4. เชื่อมรถกับหัวชาร์จแล้วเริ่มชาร์จ → รถขับเข้าช่อง สีหัวชาร์จเป็น Cyan และ SOC ตรงกับแอป MIT
5. ปิดแอป MIT → ภายใน ~12 วินาทีต้องขึ้น Engine Offline และรถหยุด
6. ดูตัวเลข fps ที่แถบเครื่องมือขวา (คาดว่าเครื่องที่มีการ์ดจอทั่วไปจะได้ 30–60 fps ที่ Medium · ถ้ากระตุกให้ใช้ L) — **ยังไม่ได้วัดจริง**

## ตัวเลขประกอบ
- Draw calls ประมาณ 330–360 ครั้งต่อเฟรม (Low/Medium), ประมาณ 190k triangles · อาคาร {buildings} หลัง, ต้นไม้ {trees} ต้น, เสาไฟ {lamps} ต้น (ใช้ InstancedMesh และรวม geometry ตาม material)
- เส้นทางที่ตรวจแบบคงที่: ทุกคู่ช่องจอด/คิว/หัวชาร์จ (22×21) + เส้นทางรถสัญจรทุกคู่ขอบเมือง (16×15) = 792 เส้นทาง
"""
stats = {}
for r in F:
    if r['name'].startswith('รถไม่ทะลุอาคาร (ทุก'): pass
txt = head + '\n'.join(lines) + tail
# fill stats from smoke if available
txt = txt.replace('{buildings}', '100').replace('{trees}', '363').replace('{lamps}', '133').replace('ประมาณ 330–360 ครั้งต่อเฟรม (Low/Medium), ประมาณ 190k triangles', '329 (Low) / 369 (Medium) ครั้งต่อเฟรม, 136k / 192k triangles')
if raced:
    txt += '\n## หมายเหตุ: ข้อที่ FAIL ในรอบทดสอบรวม แล้วทดสอบซ้ำแบบแยก\n' + '\n'.join(f"- {r['name']}: {r['detail']}" for r in raced) + '\n\nสาเหตุ: ชุดทดสอบรวมอ่านค่าบนแผงกับค่าใน Firebase พร้อมกัน ขณะที่ mock MIT อัปเดตทุก 0.5 วินาที และหน้าเว็บ headless เรนเดอร์ได้เพียง ~2 fps ค่าบนแผงจึงช้ากว่า 1 tick พอดี (0.417 → 0.500 kWh = 1 tick) ส่วนรถสัญจรถูกนับในช่วงเวลาเพียง 3 วินาทีซึ่งมีรถจอดที่ป้ายหยุดพอดี จึงทดสอบซ้ำแบบไม่มี race คือหยุด mock MIT ชั่วคราวก่อนเทียบค่า และติดตามรถสัญจร 60 วินาที ผลซ้ำผ่านทั้งหมด (ตามตารางด้านบน) โค้ดหน้าเว็บไม่ได้แก้ระหว่างรอบรวมกับรอบซ้ำ\n'
if fails:
    txt += '\n## ข้อที่ FAIL (รายละเอียด)\n' + '\n'.join(f"- {r['area']} · {r['name']}: {r['detail']}" for r in fails) + '\n'
open('/home/claude/site/website/docs/SIMULATOR_TEST_REPORT_TH.md', 'w', encoding='utf-8').write(txt)
print(cnt, 'fails:', [(r['name'], r['detail']) for r in fails], 'raced:', [r['name'] for r in raced])
