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
out = ["DELETE FROM usage; DELETE FROM sessions; DELETE FROM users;"]
seat = 0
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
    out.append(f"INSERT INTO users (id,email,name,method,plan,billing,renews_at,created_at,welcomed_at,ends_at,founder_seat) VALUES ({q(uid)},{q(email)},{q(fn+' '+ln)},{q(random.choice(['google','google','email']))},{q(plan)},{q(billing)},{q(renews)},{created},{created+60},{q(ends)},{q(fs)});")
    if random.random() < 0.8:
        seen = now - int(random.expovariate(1/(3*86400)))
        seen = max(seen, created)
        out.append(f"INSERT INTO sessions VALUES ('t{i}',{q(uid)},{created},{seen},{seen+180*86400});")
        if random.random() < 0.2:
            out.append(f"INSERT INTO sessions VALUES ('t{i}b',{q(uid)},{created+86400},{seen-3*86400},{seen+170*86400});")
    for k, w in enumerate(weeks):
        if now - k*7*86400 < created: break
        if random.random() < 0.7:
            words = random.randint(100, 9000) if plan != 'free' else min(4000, int(random.expovariate(1/1600)))
            out.append(f"INSERT INTO usage VALUES ({q(uid)},{q(w)},{words});")
open(__file__.replace('make_seed.py', 'seed.sql'), 'w').write("\n".join(out) + "\n")
print(N, 'users,', seat, 'founders')
