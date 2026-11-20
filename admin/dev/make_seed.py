# Makes dev/seed.sql: made-up people for testing the dashboard locally. Never real data.
import random, time, datetime, sys
random.seed(11)
N = int(sys.argv[1]) if len(sys.argv) > 1 else 1284
now = int(time.time())
first = "Ada Tunde Maya Chidi Priya Kwame Sofia Ibrahim Lena Daniel Amara Felix Zara Omar Ines Kofi Hana Leo Nia Yusuf Clara Emeka Aisha Jonas Mei".split()
last = "Okafor Bello Lindqvist Eze Raman Mensah Alves Musa Fischer Park Adeyemi Novak Ito Haddad Costa Boateng Sato Rossi Ndlovu Kaya".split()
def iso(t):
    d = datetime.datetime.fromtimestamp(t, datetime.UTC).isocalendar(); return f"{d[0]}-W{d[1]:02d}"
weeks = [iso(now - i*7*86400) for i in range(12)]
out = ["DELETE FROM price_moves; DELETE FROM price_changes; UPDATE prices SET cents = CASE key WHEN 'pro_monthly' THEN 600 WHEN 'pro_yearly' THEN 5400 ELSE 7900 END, updated_at = 0, updated_by = NULL; DELETE FROM usage; DELETE FROM sessions; DELETE FROM users; DELETE FROM provider_limits; DELETE FROM ai_daily; DELETE FROM ai_user_daily; DELETE FROM settings WHERE key = 'web_deploy_hook'; DELETE FROM daily_stats;"]
seat = 0
active_users = []
for i in range(N):
    age = int(random.expovariate(1/9) * 86400) if i > 40 else random.randint(0, 86400*2)
    created = now - min(age, 90*86400)
    fn, ln = random.choice(first), random.choice(last)
    r = random.random()
    plan, billing, renews, ends, fs = 'free', None, None, None, None
    if r < 0.048: plan, billing = 'pro', random.choice(['monthly']*6 + ['yearly']); renews = now + random.randint(1, 29)*86400; ends = renews if random.random() < .08 else None
    elif r < 0.066: plan = 'founder'; seat += 1; fs = seat
    uid = f"u{i:05d}"
    email = f"{fn.lower()}.{ln.lower()}{i}@example.com"
    def q(v): return 'NULL' if v is None else (str(v) if isinstance(v, int) else "'" + str(v).replace("'", "''") + "'")
    sub = f"sub_{i}" if plan == 'pro' else None
    price = (5400 if billing == 'yearly' else 600) if plan == 'pro' else (7900 if plan == 'founder' else None)
    out.append(f"INSERT INTO users (id,email,name,method,plan,billing,renews_at,created_at,welcomed_at,ends_at,founder_seat,subscription_id,price_cents) VALUES ({q(uid)},{q(email)},{q(fn+' '+ln)},{q(random.choice(['google','google','email']))},{q(plan)},{q(billing)},{q(renews)},{created},{created+60},{q(ends)},{q(fs)},{q(sub)},{q(price)});")
    if random.random() < (0.9 if plan != 'free' else 0.25): active_users.append((uid, plan))
    if random.random() < 0.8:
        seen = now - int(random.expovariate(1/(3*86400)))
        seen = max(seen, created)
        dev = random.choice(['Mac14,2, macOS 26.1', 'Mac15,12, macOS 26.1', 'Mac16,1, macOS 26.0', 'MacBookPro18,3, macOS 26.1'])
        ver = random.choice(["'1.0 (1)'", "'1.0 (2)'", 'NULL'])
        out.append(f"INSERT INTO sessions (token_hash,user_id,created_at,last_used_at,expires_at,app_version,device) VALUES ('t{i}',{q(uid)},{created},{seen},{seen+180*86400},{ver},{'NULL' if ver=='NULL' else q(dev)});")
        if random.random() < 0.2:
            out.append(f"INSERT INTO sessions (token_hash,user_id,created_at,last_used_at,expires_at) VALUES ('t{i}b',{q(uid)},{created+86400},{seen-3*86400},{seen+170*86400});")
    for k, w in enumerate(weeks):
        if now - k*7*86400 < created: break
        if random.random() < 0.7:
            words = random.randint(100, 9000) if plan != 'free' else min(4000, int(random.expovariate(1/1600)))
            out.append(f"INSERT INTO usage VALUES ({q(uid)},{q(w)},{words});")
# Groq limits and AI calls today, and 30 days of snapshots (made up)
day = datetime.datetime.fromtimestamp(now, datetime.UTC).strftime('%Y-%m-%d')
out.append(f"INSERT INTO provider_limits VALUES ('groq','whisper-large-v3-turbo',2000,588,{now+5*3600},NULL,NULL,{now-60});")
out.append(f"INSERT INTO provider_limits VALUES ('groq','openai/gpt-oss-20b',1000,360,{now+5*3600},200000,150000,{now-60});")
for k in range(13, -1, -1):
    d = datetime.datetime.fromtimestamp(now - k*86400, datetime.UTC).strftime('%Y-%m-%d')
    base = 600 + (13 - k) * 55 + random.randint(-80, 80)
    out.append(f"INSERT INTO ai_daily VALUES ('{d}','groq','whisper-large-v3-turbo','transcribe',{base},{random.randint(0,4)},{base*13},{base*480},{base*14},0,0);")
    out.append(f"INSERT INTO ai_daily VALUES ('{d}','groq','openai/gpt-oss-20b','chat',{int(base*0.7)},{random.randint(0,3)},0,{int(base*0.7)*620},0,{int(base*0.7)*900},{int(base*0.7)*260});")
    out.append(f"INSERT INTO ai_daily VALUES ('{d}','groq','openai/gpt-oss-120b','chat',{int(base*0.12)},0,0,{int(base*0.12)*900},0,{int(base*0.12)*1100},{int(base*0.12)*320});")
    if k % 4 == 0:
        out.append(f"INSERT INTO ai_daily VALUES ('{d}','workers-ai','@cf/openai/whisper-large-v3-turbo','transcribe',{random.randint(3,20)},0,{random.randint(40,200)},{random.randint(5000,20000)},0,0,0);")
# Per person this month: a few hundred people dictating, heavy users on Pro.
month_days = [datetime.datetime.fromtimestamp(now - k*86400, datetime.UTC).strftime('%Y-%m-%d') for k in range(0, int(datetime.datetime.fromtimestamp(now, datetime.UTC).day))]
for uid, plan in active_users:
    for d in random.sample(month_days, min(len(month_days), random.randint(1, 5))):
        calls = random.randint(3, 60) * (3 if plan != 'free' else 1)
        out.append(f"INSERT INTO ai_user_daily VALUES ('{d}','{uid}','groq','whisper-large-v3-turbo','transcribe',{calls},{calls*13},{calls*14},0,0);")
        out.append(f"INSERT INTO ai_user_daily VALUES ('{d}','{uid}','groq','openai/gpt-oss-20b','chat',{int(calls*0.7)},0,0,{int(calls*0.7)*900},{int(calls*0.7)*260});")
mrr = 12000
for k in range(29, -1, -1):
    d = datetime.datetime.fromtimestamp(now - k*86400, datetime.UTC).strftime('%Y-%m-%d')
    mrr += random.randint(0, 900)
    out.append(f"INSERT INTO daily_stats VALUES ('{d}',{N},{N-60},40,9,{seat},{mrr},800,{now - k*86400});")
print(N, 'users,', seat, 'founders')

# Three test accounts like Yves's: one Free, one Pro without a Polar subscription, one founder.
out.append("UPDATE users SET is_test = 1 WHERE id IN ('u00001', 'u00002', 'u00003');")
out.append("UPDATE users SET plan = 'pro', billing = 'monthly', subscription_id = NULL WHERE id = 'u00002';")
out.append("UPDATE users SET plan = 'founder', founder_seat = NULL WHERE id = 'u00003';")
out.append("INSERT OR IGNORE INTO ai_user_daily VALUES (date('now'),'u00002','groq','whisper-large-v3-turbo','transcribe',140,1800,1960,0,0);")
# Founders checked against Polar: all but two have a paid order (one test, one set by hand).
out.append("UPDATE users SET founder_order_id = 'ord_' || id WHERE plan = 'founder' AND id NOT IN ('u00003', (SELECT id FROM users WHERE plan = 'founder' AND id <> 'u00003' ORDER BY created_at DESC LIMIT 1));")
out.append("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('founder_orders_checked_at', strftime('%s','now') - 5400, 0);")
# Phase 2: a comped and a suspended person, their history, and some sent alerts.
out.append("DELETE FROM alerts_log; DELETE FROM push_subscriptions; DELETE FROM admin_audit WHERE action LIKE 'user.%' OR action LIKE 'alerts.%';")
out.append("UPDATE users SET plan = 'pro', billing = NULL, comped = 1, comp_until = strftime('%s','now') + 86400 * 61, subscription_id = NULL WHERE id = 'u00010';")
out.append("UPDATE users SET suspended_at = strftime('%s','now') - 86400 * 2 WHERE id = 'u00011';")
out.append("INSERT INTO admin_audit (actor, action, target, detail, created_at) SELECT 'kvonsaata@gmail.com', 'user.comp', email, '{\"userId\":\"u00010\",\"reason\":\"Beta tester, thanks for the bug reports\",\"until\":' || (strftime('%s','now') + 86400 * 61) || '}', strftime('%s','now') - 86400 * 3 FROM users WHERE id = 'u00010';")
out.append("INSERT INTO admin_audit (actor, action, target, detail, created_at) SELECT 'kvonsaata@gmail.com', 'user.suspend', email, '{\"userId\":\"u00011\",\"reason\":\"Shared account used on 9 Macs\"}', strftime('%s','now') - 86400 * 2 FROM users WHERE id = 'u00011';")
out.append("INSERT INTO admin_audit (actor, action, target, detail, created_at) SELECT 'kvonsaata@gmail.com', 'user.words', email, '{\"userId\":\"u00011\",\"reason\":\"Hit the limit because of the double count bug\",\"before\":3980,\"after\":0}', strftime('%s','now') - 86400 * 5 FROM users WHERE id = 'u00011';")
for i, (kind, title, body, em, pu, ago) in enumerate([
    ('digest', 'Sayd yesterday: 14 sign-ups, 2 new Pro', '14 sign-ups, 2 new Pro. MRR $318. Busiest AI limit 41%.', 1, 1, 3600 * 5),
    ('capacity', "Whisper turbo audio at 82% of today''s free limit", 'Today Sayd used 6.6 of 8 hours of audio on the free plan.', 1, 1, 3600 * 30),
    ('refunds', 'Refund: $6', '$6 was refunded for Sayd Pro Monthly (ada@example.com).', 1, 1, 3600 * 52),
    ('errors', '6% of cloud requests failed', '9 of 150 cloud requests failed in the last 15 minutes.', 1, 0, 3600 * 75),
]):
    out.append(f"INSERT INTO alerts_log (kind, dedupe, title, body, emailed, pushed, created_at) VALUES ('{kind}', '{i}', '{title}', '{body}', {em}, {pu}, strftime('%s','now') - {ago});")
out.append("INSERT INTO push_subscriptions (endpoint, p256dh, auth, member_email, label, created_at, last_ok_at) VALUES ('https://web.push.apple.com/sample-iphone', 'x', 'y', 'kvonsaata@gmail.com', 'iPhone, home screen app', strftime('%s','now') - 86400 * 2, strftime('%s','now') - 3600 * 5);")
# Anonymous app counts (app_events_daily), last 30 days.
import random as _r
_r.seed(7)
out.append("DELETE FROM app_events_daily;")
def ev(day, name, detail, ver, c, t=0):
    out.append(f"INSERT INTO app_events_daily (day, name, detail, app_version, count, total) VALUES (date('now', '-{day} day'), '{name}', '{detail}', '{ver}', {c}, {t}) ON CONFLICT DO UPDATE SET count = count + excluded.count, total = total + excluded.total;")
for day in range(1, 31):
    macs = 120 + (30 - day) * 9 + _r.randint(-15, 15)
    for ver, share in (('1.0 (2)', 0.8 if day < 10 else 0.3), ('1.0 (1)', 0.2 if day < 10 else 0.7)):
        m = max(1, int(macs * share))
        ev(day, 'active', '', ver, m)
        ev(day, 'macos', '27.2' if share > 0.5 else '26.1', ver, m)
        cloud, local = m * 9, m * 4
        ev(day, 'dictation', 'cloud', ver, cloud, cloud * 31)
        ev(day, 'dictation', 'this_mac', ver, local, local * 24)
        for b, f in (('1-9', .22), ('10-29', .41), ('30-99', .3), ('100+', .07)): ev(day, 'length', b, ver, int((cloud + local) * f))
        for st, f in (('instant', .46), ('polish', .31), ('structure', .14), ('pidgin', .09)): ev(day, 'style', st, ver, int((cloud + local) * f))
        ev(day, 'fallback', 'whisper_failed', ver, _r.randint(0, 6))
        ev(day, 'feature', 'dictionary_add', ver, _r.randint(4, 20))
        ev(day, 'feature', 'summary_week', ver, _r.randint(1, 8))
        ev(day, 'feature', 'summary_note', ver, _r.randint(2, 12))
        ev(day, 'limit', 'reached', ver, _r.randint(0, 5))
    for st, c in (('welcome', 30), ('account', 27), ('mic', 25), ('ax', 24), ('key', 21), ('engine', 21), ('rep1', 20), ('rep2', 18), ('apps', 17), ('words', 17), ('done', 16)):
        ev(day, 'setup', st, '1.0 (2)', c + _r.randint(-2, 2))
    ev(day, 'checkout', 'monthly', '1.0 (2)', _r.randint(0, 4))
    ev(day, 'checkout', 'yearly', '1.0 (2)', _r.randint(0, 2))
    ev(day, 'checkout', 'founder', '1.0 (2)', _r.randint(0, 1))

# Deleted accounts (kept 30 days so they can be restored), 7 Nov 2026.
out.append("DELETE FROM deleted_users;")
_del = [
  ('del1', 'amara.okafor@example.com', 'Amara Okafor', 'google', 'pro', 'self', 'too_expensive', None, 2),
  ('del2', 'liam.chen@example.com', 'Liam Chen', 'email', 'free', 'self', 'not_accurate', 'It kept mishearing my Yoruba names.', 5),
  ('del3', 'sofia.r@example.com', 'Sofia Rossi', 'google', 'free', 'self', None, None, 11),
  ('del4', 'tunde.b@example.com', 'Tunde Bakare', 'email', 'founder', 'kvonsaata@gmail.com', None, 'Asked by email to delete everything.', 19),
  ('del5', 'grace.o@example.com', 'Grace Obi', 'google', 'free', 'self', 'switching', None, 26),
]
for i, em, nm, me, pl, by, rs, nt, ago in _del:
    q = lambda v: 'NULL' if v is None else "'" + str(v).replace("'", "''") + "'"
    uj = '{"id":"%s","email":"%s","name":"%s","method":"%s","plan":"%s","created_at":1790000000}' % (i, em, nm, me, pl)
    usage = '[{"week":"2026-W44","words":1840},{"week":"2026-W45","words":920}]'
    out.append(f"INSERT INTO deleted_users (id, email, name, method, plan, is_test, created_at, last_seen, words_total, deleted_at, erase_at, by, reason, note, user_json, usage_json) VALUES ('{i}', '{em}', '{nm}', '{me}', '{pl}', 0, strftime('%s','now') - 86400 * {ago + 60}, strftime('%s','now') - 86400 * {ago + 1}, 2760, strftime('%s','now') - 86400 * {ago}, strftime('%s','now') - 86400 * {ago} + 86400 * 30, {q(by)}, {q(rs)}, {q(nt)}, {q(uj)}, {q(usage)});")

# Build 22 (20 Nov 2026): where people use Sayd, how recent ones signed up, feedback from the apps, a Play subscriber.
_r.seed(22)
out.append("DELETE FROM user_platforms; DELETE FROM feedback; DELETE FROM user_notes;")
out.append("UPDATE users SET plan = 'pro', billing = 'monthly', comped = 0, subscription_id = 'play:tok15', renews_at = strftime('%s','now') + 86400 * 28, ends_at = NULL, price_cents = 600 WHERE id = 'u00015';")
out.append("UPDATE users SET signup_platform = 'android', signup_device = 'Android samsung SM-G970F', signup_version = '0.2.0 (21)' WHERE id = 'u00015';")
out.append("INSERT INTO user_notes (user_id, body, updated_at, updated_by) VALUES ('u00015', 'Met at the Lagos meetup. Wants Pidgin in Slack. Paid on Play after the 401 fix, so check his first order.', strftime('%s','now') - 86400, 'kvonsaata@gmail.com');")
devices = {'android': ['Android samsung SM-G970F', 'Android Infinix X6833B', 'Android TECNO KJ5', 'Android Google Pixel 7'], 'mac': ['Mac14,2, macOS 27.2', 'Mac15,12, macOS 26.1'], 'windows': ['PC X64, Windows 26100', 'PC Arm64, Windows 22631']}
vers = {'android': '0.2.0 (21)', 'mac': '1.0.2 (12)', 'windows': 'Windows 0.3 (26)'}
for i in range(1, 120):
    uid = f"u{i:05d}"
    plats = _r.sample(['android', 'mac', 'windows'], _r.choice([1, 1, 2, 2, 3]))
    if uid == 'u00015': plats = ['android', 'mac']
    for j, pf in enumerate(plats):
        last = 3600 * _r.randint(1, 24 * 20) if j else 3600 * _r.randint(1, 72)
        out.append(f"INSERT INTO user_platforms (user_id, platform, app_version, device, first_seen, last_seen) SELECT '{uid}', '{pf}', '{vers[pf]}', '{_r.choice(devices[pf])}', created_at, strftime('%s','now') - {last} FROM users WHERE id = '{uid}';")
    if i % 3 == 0:
        pf = plats[0]
        out.append(f"UPDATE users SET signup_platform = '{pf}', signup_device = '{_r.choice(devices[pf])}', signup_version = '{vers[pf]}' WHERE id = '{uid}' AND signup_platform IS NULL;")
msgs = [
  ('bad', 'words,tab', 'Structure dropped my last line when I talked fast. Happened twice today in Slack.'),
  ('okay', 'tab', 'The talk tab sits on top of the send button in Instagram comments.'),
  ('okay', 'pidgin', 'Would love a Ghana Pidgin option.'),
  ('bad', 'slow', 'It took about 6 seconds to paste on mobile data.'),
  ('okay', 'price', 'Pro is a bit much in naira. A student price would help.'),
  ('bad', 'words', 'It wrote Tobi as Toby every time, even after adding it to the Dictionary.'),
  (None, '', 'Can you add a way to dictate into WhatsApp voice notes as text?'),
  (None, 'other', 'The update bar showed twice after restarting.'),
]
n_ = 0
for w in range(8):
    for k in range(_r.randint(9, 16) + w):
        uid = f"u{_r.randint(1, 119):05d}"
        ago = 86400 * (7 * (7 - w) + _r.random() * 7)
        r = _r.random()
        ans = 'great' if r < 0.6 + w * 0.015 else ('okay' if r < 0.85 else 'bad')
        n_ += 1
        fid = f"fb{n_:04d}"
        if ans == 'great':
            out.append(f"INSERT INTO feedback (id, user_id, created_at, source, answer, platform, app_version, reviewed, status) VALUES ('{fid}', '{uid}', strftime('%s','now') - {int(ago)}, 'week', 'great', 'android', '0.2.2 (22)', {1 if _r.random() < .8 else 0}, 'done');")
        else:
            m = _r.choice([x for x in msgs if x[0] == ans] or msgs)
            text = m[2] if _r.random() < .6 else ''
            st = 'open' if ago < 86400 * 5 else 'done'
            out.append(f"INSERT INTO feedback (id, user_id, created_at, source, answer, reasons, message, platform, app_version, device, status, done_at, done_by) VALUES ('{fid}', '{uid}', strftime('%s','now') - {int(ago)}, 'week', '{ans}', '{m[1]}', '{text.replace(chr(39), chr(39)*2)}', 'android', '0.2.2 (22)', 'Android samsung SM-G970F', '{st}', {'NULL' if st == 'open' else 'strftime(' + chr(39) + '%s' + chr(39) + ',' + chr(39) + 'now' + chr(39) + ')'}, {'NULL' if st == 'open' else chr(39) + 'kvonsaata@gmail.com' + chr(39)});")
    for k in range(12 + w * 3):
        uid = f"u{_r.randint(1, 119):05d}"
        n_ += 1
        up = _r.random() < 0.88
        out.append(f"INSERT INTO feedback (id, user_id, created_at, source, answer, platform, app_version, style, app_name, status) VALUES ('fb{n_:04d}', '{uid}', strftime('%s','now') - {int(86400 * (7 * (7 - w) + _r.random() * 7))}, 'thumbs', '{'up' if up else 'down'}', 'android', '0.2.2 (22)', '{_r.choice(['Polish', 'Structure', 'Instant', 'Pidgin'])}', '{_r.choice(['Gmail', 'WhatsApp', 'Slack', 'Instagram'])}', '{'done' if up else 'open'}');")
# The newest few, so the top of the list reads well.
for j, (uid, ans, rs, text, ago) in enumerate([('u00015', 'bad', 'words,tab', msgs[0][2], 720), ('u00021', 'okay', 'tab', msgs[1][2], 3600), ('u00033', None, '', msgs[6][2], 3600 * 9)]):
    out.append(f"INSERT INTO feedback (id, user_id, created_at, source, answer, reasons, message, platform, app_version, device, last_error, status) VALUES ('fbtop{j}', '{uid}', strftime('%s','now') - {ago}, '{'week' if ans else 'sheet'}', {('NULL' if not ans else chr(39) + ans + chr(39))}, '{rs}', '{text.replace(chr(39), chr(39)*2)}', 'android', '0.2.2 (22)', 'Android samsung SM-G970F', 'none', 'open');")
out.append("INSERT INTO feedback (id, user_id, created_at, source, answer, style, app_name, platform, app_version, status) VALUES ('fbtop9', 'u00015', strftime('%s','now') - 86400 * 2, 'thumbs', 'down', 'Polish', 'Gmail', 'android', '0.2.2 (22)', 'open');")
out.append("INSERT INTO feedback (id, user_id, created_at, source, answer, platform, app_version, reviewed, status) VALUES ('fbtop8', 'u00015', strftime('%s','now') - 86400 * 6, 'week', 'great', 'android', '0.2.2 (22)', 1, 'done');")
open(__file__.replace('make_seed.py', 'seed.sql'), 'w').write("\n".join(out) + "\n")
