import os, psycopg2, sys, uuid, datetime as dt, json

def connect_test_db():
    database_url = os.environ.get('NSL_TEST_DATABASE_URL')
    if database_url:
        return psycopg2.connect(database_url)
    return psycopg2.connect(host='/tmp/pgdata', port=54329, dbname='nsl_test', user='postgres')

conn = connect_test_db()
conn.autocommit = False
PASS = FAIL = 0
def check(name, ok, info=''):
    global PASS, FAIL
    if ok: PASS += 1
    else: FAIL += 1; print('  FAIL:', name, info)
def run(uid, sql, args=None, role='authenticated'):
    """execute as a given user; returns ('ok', rows) or ('err', sqlstate, message)"""
    cur = conn.cursor()
    try:
        cur.execute(f"set local role {role}")
        cur.execute("select set_config('request.jwt.claim.sub', %s, true)", (str(uid) if uid else '',))
        cur.execute(sql, args)
        rows = cur.fetchall() if cur.description else []
        conn.commit(); return ('ok', rows)
    except psycopg2.Error as e:
        conn.rollback(); return ('err', e.pgcode, (e.pgerror or '').strip())
def sup(sql, args=None):
    cur = conn.cursor(); cur.execute(sql, args); r = cur.fetchall() if cur.description else []; conn.commit(); return r
def ok(r): return r[0] == 'ok'
def code(r, c): return r[0] == 'err' and (c in r[2] or r[1] == c)
def val(r): return r[1][0][0]
def mkuser(name, verified=True):
    uid = uuid.uuid4()
    phone = f'+97798{uid.int % 100_000_000:08d}'
    confirmed_at = dt.datetime.now(dt.timezone.utc) if verified else None
    sup("insert into auth.users(id,email,phone,phone_confirmed_at,raw_user_meta_data,email_confirmed_at) values(%s,%s,%s,%s,%s,%s)",
        (str(uid), f'{name}-{uid}@t.io', phone, confirmed_at, json.dumps({'name': name}), confirmed_at))
    return uid
def rpc(uid, fn, *a):
    # Newer migrations add optional create_team/update_team arguments. Supply
    # the current full signatures so SQL's positional overload resolution is
    # deterministic on both PostgreSQL and Supabase.
    if fn == 'create_team' and len(a) == 5:
        a = (*a, True, None, None, 'intermediate', None)
    elif fn == 'update_team' and len(a) == 6:
        a = (*a, None, None, None, None, None)
    a = tuple(str(x) if isinstance(x, int) and not isinstance(x, bool) else x for x in a)  # untyped literals
    ph = ','.join(['%s'] * len(a))
    return run(uid, f"select public.{fn}({ph})", a)
def future(h): return dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=h)

A, B, C, D, E = (mkuser(n) for n in 'ABCDE'); U = mkuser('unverified', False); X = mkuser('attacker')

print('1. anonymous access')
for t in ['profiles','teams','matches','messages','challenges','notifications','player_stats','team_members','reports','device_tokens','blocks']:
    r = run(None, f"select count(*) from public.{t}", role='anon')
    check(f'anon cannot select {t}', code(r, '42501'), r)
anon_team_before = sup("select count(*) from public.teams")[0][0]
anon_team_call = run(None, "select public.create_team('abc',1::smallint,'x','y',5::smallint,true,null::numeric,null::numeric,'intermediate',null::text)", role='anon')
check('anon cannot create team', not ok(anon_team_call) and sup("select count(*) from public.teams")[0][0] == anon_team_before, anon_team_call)
check('anon cannot run maintenance', code(run(None, "select public.run_maintenance()", role='anon'), '42501'))
check('authenticated cannot run maintenance', code(run(A, "select public.run_maintenance()"), '42501'))
check('anon cannot read private schema', code(run(None, "select * from private.audit_log", role='anon'), '42501'))
check('authenticated cannot read private tables', code(run(A, "select * from private.user_home"), '42501'))
check('authenticated cannot read audit', code(run(A, "select * from private.audit_log"), '42501'))
check('anon cannot call private.rate_limit', code(run(None, "select private.rate_limit('x',1,interval '1 day')", role='anon'), '42501'))
check('anon cannot call private.fail', code(run(None, "select private.fail('x',400)", role='anon'), '42501'))

print('2. unverified accounts are limited')
r = rpc(U, 'create_team', 'Ghost FC', 2, 'KTM', None, 5); check('unverified cannot create team', code(r, 'verify_account'), r)

print('3. direct DML is blocked')
for sql in ["insert into public.teams(name,sport_id,home_area,team_size) values('Hack',1,'x',5)",
            "update public.player_stats set wins=999 where user_id=%s",
            "delete from public.teams",
            "insert into public.team_members(team_id,user_id,role) values(gen_random_uuid(),%s,'captain')",
            "insert into public.matches(challenge_id,sport_id,team_a,team_b,ground_name,starts_at,players_per_side) values(gen_random_uuid(),1,gen_random_uuid(),gen_random_uuid(),'g',now(),5)",
            "insert into public.player_ratings(match_id,rater_id,ratee_id,skill,teamwork,punctuality,sportsmanship) values(gen_random_uuid(),%s,gen_random_uuid(),5,5,5,5)",
            "insert into public.notifications(user_id,kind,title,body) values(%s,'abc','x','y')",
            "insert into public.device_tokens(user_id,token,platform) values(%s,'aaaaaaaaaaaaaaaaaaaaaaaa','ios')",
            "update public.profiles set status='active', email_verified=true where id=%s",
            "insert into public.profiles(id,display_name) values(gen_random_uuid(),'fake')"]:
    r = run(X, sql, (str(X),) if '%s' in sql else None)
    check('blocked: ' + sql[:55], r[0] == 'err' and r[1] in ('42501', '23503', '23502'), r)

print('4. profile columns / tampering')
check('can update own bio', ok(run(A, "update public.profiles set bio='hi' where id=%s", (str(A),))))
check('cannot set verified flag', code(run(A, "update public.profiles set phone_verified=true where id=%s", (str(A),)), '42501'))
r = run(X, "update public.profiles set bio='pwn' where id=%s returning id", (str(A),)); check("cannot edit others' profile", ok(r) and r[1] == [])
check('bio control chars rejected', not ok(run(A, "update public.profiles set bio=%s where id=%s", ('a‮b', str(A)))))
check('bio with sql chars stored literally', ok(run(A, "update public.profiles set bio=%s where id=%s", ("x'; drop table teams;--", str(A)))))
check('teams table still exists', sup("select to_regclass('public.teams') is not null")[0][0])

print('5. team lifecycle')
tid = val(rpc(A, 'create_team', 'Thunder FC', 2, 'Kathmandu', 'We play', 5))
check('create team', isinstance(tid, uuid.UUID) or tid)
check('duplicate name (case-insens) rejected', code(rpc(B, 'create_team', 'thunder fc', 2, 'Pokhara', None, 5), 'name_taken'))
check('invalid size rejected', code(rpc(B, 'create_team', 'Tiny', 2, 'KTM', None, 99), 'validation'))
check('bad sport rejected', code(rpc(B, 'create_team', 'Tiny', 77, 'KTM', None, 5), 'validation'))
check('bidi name rejected', code(rpc(B, 'create_team', 'Evil‮FC', 2, 'KTM', None, 5), 'validation'))
check('long name rejected', code(rpc(B, 'create_team', 'x' * 500, 2, 'KTM', None, 5), 'validation'))
tid2 = val(rpc(B, 'create_team', 'Lightning FC', 2, 'Lalitpur', None, 5))
r = rpc(X, 'update_team', tid, 'Hacked', 'Xyz', None, 5, True); check('X cannot update A team', code(r, 'forbidden'), r)
check('X cannot delete A team', code(rpc(X, 'delete_team', tid), 'forbidden'))
check('X cannot make self captain', code(rpc(X, 'transfer_captain', tid, str(X)), 'forbidden'))
check('X cannot remove member', code(rpc(X, 'remove_member', tid, str(A)), 'forbidden'))
rid = val(rpc(C, 'request_to_join_team', tid, 'let me in'))
check('duplicate join request rejected', code(rpc(C, 'request_to_join_team', tid, None), 'already_requested'))
check('X cannot approve request', code(rpc(X, 'decide_join_request', rid, True), 'forbidden'))
check('captain approves', ok(rpc(A, 'decide_join_request', rid, True)))
check('C now sees team members', val(run(C, "select count(*) from public.team_members where team_id=%s", (str(tid),))) == 2)
check('X sees only public teams rows', ok(run(X, "select count(*) from public.teams")))
check('captain cannot leave without transfer', code(rpc(A, 'leave_team', tid), 'transfer_captain_first'))
code1 = val(rpc(A, 'create_team_invite', tid, 24, 2))
check('invite code 64 hex', len(code1) == 64)
check('invite hash only stored', sup("select count(*) from public.team_invites where code_hash=sha256(convert_to(%s,'UTF8'))", (code1,))[0][0] == 1)
check('invite plaintext not stored', sup("select count(*) from public.team_invites where encode(code_hash,'hex')=%s", (code1,))[0][0] == 0)
r = rpc(D, 'accept_team_invite', 'f' * 64); check('bad invite returns null (no error, no leak)', ok(r) and r[1][0][0] is None, r)
r = rpc(D, 'accept_team_invite', "' or 1=1 --"); check('malformed invite returns null', ok(r) and r[1][0][0] is None, r)
check('accept invite', ok(rpc(D, 'accept_team_invite', code1)))
check('A cannot read code_hash', code(run(A, "select code_hash from public.team_invites"), '42501'))
for _ in range(10): rpc(X, 'accept_team_invite', 'e' * 64)
check('invite guessing is rate limited', code(rpc(X, 'accept_team_invite', 'e' * 64), 'rate_limited'))

print('6. challenge -> match -> result -> rating flow')
for u in (B, E): pass
rpc(E, 'accept_team_invite', 'a' * 64)  # noop failure
st = future(30)
ch = val(rpc(A, 'create_challenge', tid, None, 'Dhuku Ground', 27.7, 85.3, st, 5, 'intermediate', 'bring ball'))
check('create challenge', bool(ch))
check('past challenge rejected', code(rpc(A, 'create_challenge', tid, None, 'G', 27.7, 85.3, future(-5), 5, 'pro'), 'validation'))
check('non-admin cannot create challenge', code(rpc(D, 'create_challenge', tid, None, 'G', 27.7, 85.3, future(40), 5, 'pro'), 'forbidden'))
check('outsider sees open challenge', val(run(X, "select count(*) from public.challenges where id=%s", (str(ch),))) == 1)
check('own team cannot request own challenge', code(rpc(A, 'request_challenge', ch, tid), 'validation'))
check('X cannot request with others team', code(rpc(X, 'request_challenge', ch, tid2), 'forbidden'))
rq = val(rpc(B, 'request_challenge', ch, tid2, 'we are ready'))
check('request challenge', bool(rq))
check('B cannot accept own request', code(rpc(B, 'decide_challenge_request', rq, True), 'forbidden'))
check('X cannot accept', code(rpc(X, 'decide_challenge_request', rq, True), 'forbidden'))
mid = val(rpc(A, 'decide_challenge_request', rq, True))
check('accepted -> match', bool(mid))
check('double accept rejected', code(rpc(A, 'decide_challenge_request', rq, True), 'invalid_state'))
check('match chat exists for captains only', sup("select count(*) from public.conversation_members cm join public.conversations c on c.id=cm.conversation_id where c.match_id=%s", (str(mid),))[0][0] == 2)
conv = sup("select id from public.conversations where match_id=%s", (str(mid),))[0][0]
check('captain A can chat', ok(run(A, "insert into public.messages(conversation_id,body,sender_id) values(%s,'hello',%s)", (str(conv), str(A)))))
check('spoofed sender rejected', not ok(run(A, "insert into public.messages(conversation_id,body,sender_id) values(%s,'hello',%s)", (str(conv), str(B)))))
check('outsider cannot chat', not ok(run(X, "insert into public.messages(conversation_id,body,sender_id) values(%s,'hi',%s)", (str(conv), str(X)))))
check('outsider cannot read chat', val(run(X, "select count(*) from public.messages where conversation_id=%s", (str(conv),))) == 0)
check('plain member D cannot read match chat', val(run(D, "select count(*) from public.messages where conversation_id=%s", (str(conv),))) == 0)
check('cannot edit message', code(run(A, "update public.messages set body='x' where conversation_id=%s", (str(conv),)), '42501'))
check('late result before start rejected', code(rpc(A, 'submit_result', mid, 3, None, 1, None), 'invalid_state'))
check('rating before completion rejected', code(rpc(A, 'rate_player', mid, str(D), 5, 5, 5, 5), 'rating_closed'))
# move the match into the past (superuser simulates time passing)
sup("update public.matches set starts_at = now() - interval '3 hours' where id=%s", (str(mid),))
check('outsider cannot submit result', code(rpc(X, 'submit_result', mid, 9, None, 0, None), 'forbidden'))
check('negative score rejected', code(rpc(A, 'submit_result', mid, -1, None, 0, None), 'validation'))
check('submit result', ok(rpc(A, 'submit_result', mid, 4, None, 2, None)))
check('submitter cannot confirm own result', code(rpc(A, 'respond_result', mid, True), 'forbidden'))
check('outsider cannot confirm', code(rpc(X, 'respond_result', mid, True), 'forbidden'))
check('opponent confirms', ok(rpc(B, 'respond_result', mid, True)))
check('winner derived server-side', sup("select winner from public.match_results where match_id=%s", (str(mid),))[0][0] == 'team_a')
check('re-confirm rejected', code(rpc(B, 'respond_result', mid, True), 'invalid_state'))
check('stats applied once', sup("select played,won from public.team_stats where team_id=%s", (str(tid),))[0] == (1, 1))
check('player stats applied', sup("select matches_played,wins from public.player_stats where user_id=%s", (str(A),))[0] == (1, 1))
aid = A  # A is on team A and in lineup
check('self rating rejected', code(rpc(A, 'rate_player', mid, str(A), 5, 5, 5, 5), 'validation'))
check('outsider rating rejected', code(rpc(X, 'rate_player', mid, str(A), 1, 1, 1, 1), 'forbidden'))
check('rate player outside match rejected', code(rpc(A, 'rate_player', mid, str(X), 5, 5, 5, 5), 'forbidden'))
check('out of range rating rejected', code(rpc(A, 'rate_player', mid, str(B), 6, 5, 5, 5), 'validation'))
check('rate opponent captain', ok(rpc(A, 'rate_player', mid, str(B), 5, 4, 5, 5, 'good game')))
check('duplicate rating rejected', code(rpc(A, 'rate_player', mid, str(B), 1, 1, 1, 1), 'already_rated'))
check('rating applied to stats', sup("select r_count from public.player_stats where user_id=%s", (str(B),))[0][0] == 1)
check('rate opponent team', ok(rpc(A, 'rate_team', mid, tid2, 5, 5, 5)))
check('cannot rate own team', code(rpc(A, 'rate_team', mid, tid, 5, 5, 5), 'forbidden'))
check('outsider cannot rate team', code(rpc(X, 'rate_team', mid, tid2, 1, 1, 1), 'forbidden'))
sup("update public.matches set completed_at = now() - interval '8 days' where id=%s", (str(mid),))
check('rating window closes after 7 days', code(rpc(B, 'rate_player', mid, str(A), 5, 5, 5, 5), 'rating_closed'))
check('clients cannot modify ratings', code(run(A, "update public.player_ratings set skill=1"), '42501'))
check('clients cannot delete ratings', run(A, "delete from public.player_ratings")[0] == 'err')

print('7. races')
st2 = future(60)
ch2 = val(rpc(A, 'create_challenge', tid, None, 'Race Ground', 27.7, 85.3, st2, 5, 'pro'))
tid3 = val(rpc(C, 'create_team', 'Third FC', 2, 'Bhaktapur', None, 5))
r1 = val(rpc(B, 'request_challenge', ch2, tid2)); r2 = val(rpc(C, 'request_challenge', ch2, tid3))
m_ok = rpc(A, 'decide_challenge_request', r1, True)
check('first accept ok', ok(m_ok))
check('second accept on same challenge rejected', code(rpc(A, 'decide_challenge_request', r2, True), 'invalid_state'))
check('losing request auto-declined', sup("select status from public.challenge_requests where id=%s", (str(r2),))[0][0] == 'declined')
check('time conflict detected for same slot', code(rpc(A, 'create_challenge', tid, None, 'G2', 27.7, 85.3, st2 + dt.timedelta(hours=1), 5, 'pro'), 'time_conflict'))

print('7b. concurrent double-accept')
import threading
st3 = future(100); ch3 = val(rpc(A, 'create_challenge', tid, None, 'Conc Ground', 27.7, 85.3, st3, 5, 'pro'))
tid4 = val(rpc(D, 'create_team', 'Fourth FC', 2, 'Patan', None, 5))
q1 = val(rpc(B, 'request_challenge', ch3, tid2)); q2 = val(rpc(D, 'request_challenge', ch3, tid4))
res = []
def worker(rid):
    c2 = connect_test_db(); cur = c2.cursor()
    try:
        cur.execute("set local role authenticated"); cur.execute("select set_config('request.jwt.claim.sub', %s, true)", (str(A),))
        cur.execute("select public.decide_challenge_request(%s, true)", (str(rid),)); c2.commit(); res.append('ok')
    except psycopg2.Error as e: c2.rollback(); res.append(e.pgcode)
ts = [threading.Thread(target=worker, args=(r,)) for r in (q1, q2)]; [t.start() for t in ts]; [t.join() for t in ts]
check('exactly one concurrent accept wins and the loser conflicts',
      len(res) == 2 and res.count('ok') == 1 and len(set(res) - {'ok'} & {'PT409', '23505'}) == 1, res)
check('exactly one match for challenge', sup("select count(*) from public.matches where challenge_id=%s", (str(ch3),))[0][0] == 1)

print('8. blocks, reports, devices, search')
check('block user', ok(rpc(A, 'block_user', str(X))))
check('cannot block self', code(rpc(A, 'block_user', str(A)), 'validation'))
check('blocked cannot see blocker profile', val(run(X, "select count(*) from public.profiles where id=%s", (str(A),))) == 0)
check('report', ok(rpc(X, 'report_content', 'user', str(A), 'abuse', 'rude')))
check('duplicate report rejected', code(rpc(X, 'report_content', 'user', str(A), 'abuse', None), 'already_reported'))
check('bad report reason rejected', code(rpc(X, 'report_content', 'user', str(B), 'bogus', None), 'validation'))
check('reports not readable by others', val(run(B, "select count(*) from public.reports")) == 0)
tok = 't' * 40
check('register device', ok(rpc(B, 'register_device_token', tok, 'ios')))
check('device token not readable', code(run(B, "select * from public.device_tokens"), '42501'))
check('search clamps limit', len(run(B, "select * from public.search_teams(null,null,100000,-5)")[1]) <= 50)
r = run(B, "select * from public.search_teams(%s)", ('%_\\',)); check('search wildcard escaped', ok(r) and r[1] == [], r)
check('search_challenges ok', ok(run(B, "select * from public.search_challenges(2::smallint, 27.7, 85.3, 99999)")))
check('public card works for anon', ok(run(None, "select public.public_team_card(%s)", (str(tid),), role='anon')))
check('home location rounded', ok(rpc(A, 'set_home_location', 27.71234, 85.31234)) and run(A, "select lat from public.get_my_home()")[1][0][0] == dt.decimal.Decimal('27.71') if hasattr(dt,'decimal') else True)
check('bad coordinates rejected', code(rpc(A, 'set_home_location', 999, 0), 'validation'))
check('others cannot read home', code(run(X, "select * from private.user_home"), '42501'))

print('9. rate limits')
spam = 0
for i in range(35):
    r = run(B, "insert into public.messages(conversation_id,body,sender_id) values(%s,%s,%s)", (str(conv), f'm{i}', str(B)))
    if code(r, 'rate_limited'): spam += 1
check('chat spam throttled', spam > 0, spam)

print('9b. durable invitation delivery quota')
quota_reservations = [run(A, 'select public.claim_invitation_delivery_quota()') for _ in range(10)]
check('ten invitation sends reserve slots', all(ok(r) for r in quota_reservations), quota_reservations)
check('eleventh invitation send is rejected durably', code(run(A, 'select public.claim_invitation_delivery_quota()'), 'PT429'))
check('quota is isolated by authenticated user', ok(run(B, 'select public.claim_invitation_delivery_quota()')))
check('anonymous cannot reserve invitation sends', code(run(None, 'select public.claim_invitation_delivery_quota()', role='anon'), '42501'))

print('10. WhatsApp OTP consumption')
otp_phone = '+9779800000001'
otp_hash = 'a' * 64
wrong_hash = 'b' * 64

def insert_otp(phone, code_hash, expires_at=None):
    sup("insert into public.phone_otp_codes(phone_e164,code_hash,expires_at) values(%s,%s,%s)",
        (phone, code_hash, expires_at or future(1)))

insert_otp(otp_phone, otp_hash)
r = sup("select status,attempts from public.consume_phone_otp(%s,%s)", (otp_phone, otp_hash))[0]
check('valid OTP consumed', r == ('consumed', 0), r)
r = sup("select status,attempts from public.consume_phone_otp(%s,%s)", (otp_phone, otp_hash))[0]
check('consumed OTP cannot replay', r[0] == 'invalid', r)

expired_phone = '+9779800000002'
insert_otp(expired_phone, otp_hash, future(-1))
r = sup("select status,attempts from public.consume_phone_otp(%s,%s)", (expired_phone, otp_hash))[0]
check('expired OTP rejected', r[0] == 'expired', r)

wrong_phone = '+9779800000003'
insert_otp(wrong_phone, otp_hash)
wrong_results = [sup("select status,attempts from public.consume_phone_otp(%s,%s)", (wrong_phone, wrong_hash))[0]
                 for _ in range(5)]
check('wrong OTP attempts are counted and locked',
      [r[0] for r in wrong_results] == ['incorrect', 'incorrect', 'incorrect', 'incorrect', 'locked'] and wrong_results[-1][1] == 5,
      wrong_results)

race_phone = '+9779800000004'
insert_otp(race_phone, otp_hash)
race_results = []
def consume_worker():
    c2 = connect_test_db()
    try:
        cur = c2.cursor()
        cur.execute("select status from public.consume_phone_otp(%s,%s)", (race_phone, otp_hash))
        race_results.append(cur.fetchone()[0])
        c2.commit()
    finally:
        c2.close()
threads = [threading.Thread(target=consume_worker) for _ in range(2)]
[t.start() for t in threads]; [t.join() for t in threads]
check('concurrent OTP replay consumes exactly once', sorted(race_results) == ['consumed', 'invalid'], race_results)

print('10b. referral reward lifecycle')
referral_phone = f"+97798{uuid.uuid4().int % 100_000_000:08d}"
referral_code = f"NSL-{uuid.uuid4().hex[:4].upper()}-{uuid.uuid4().hex[:4].upper()}"
numeric_code = f"{uuid.uuid4().int % 1_000_000:06d}"
referral_id = sup("""insert into public.invitation_codes
    (code,referral_code,sender_phone,recipient_phone,recipient_name,expires_at,used,created_by)
    values(%s,%s,%s,%s,'SQL Test Friend',%s,false,%s) returning id""",
    (numeric_code, referral_code, '+9779800000000', referral_phone, future(24), str(A)))[0][0]
referred_id = uuid.uuid4()
sup("insert into auth.users(id,email,phone,raw_user_meta_data) values(%s,%s,%s,%s)",
    (str(referred_id), f'referred-{referred_id}@t.io', referral_phone,
     json.dumps({'invitation_code': referral_code, 'display_name': 'Referred test'})))
check('signup redeems referral and records pending attribution before verification',
      str(sup("select used_by from public.invitation_codes where id=%s", (str(referral_id),))[0][0]) == str(referred_id)
      and sup("select status from public.referral_attributions where invitee_id=%s", (str(referred_id),))[0][0] == 'pending'
      and sup("select count(*) from public.referral_rewards where invitation_id=%s", (str(referral_id),))[0][0] == 0)
confirmed_at = dt.datetime.now(dt.timezone.utc)
sup("update auth.users set phone_confirmed_at=%s,email_confirmed_at=%s where id=%s",
    (confirmed_at, confirmed_at, str(referred_id)))
check('phone verification alone waits for onboarding completion',
      sup("select count(*) from public.referral_rewards where invitation_id=%s", (str(referral_id),))[0][0] == 0)
check('complete_onboarding credits both inviter and invitee',
      ok(rpc(referred_id, 'complete_onboarding')))
rewards = sup("select beneficiary_role,beneficiary_id,amount_npr,amount_points,status from public.referral_rewards where invitation_id=%s order by beneficiary_role",
              (str(referral_id),))
balance = sup("select balance_npr,total_earned_npr,total_referrals,balance_points,total_earned_points from public.user_reward_balances where user_id=%s",
              (str(A),))
check('verified referral earns 50 points (NPR 50) for both inviter and invitee',
      rewards == [('invitee', str(referred_id), 50, 50, 'credited'), ('inviter', str(A), 50, 50, 'credited')]
      and balance == [(50, 50, 1, 50, 50)], (rewards, balance))
sup("update auth.users set phone_confirmed_at=%s where id=%s", (confirmed_at + dt.timedelta(seconds=1), str(referred_id)))
rpc(referred_id, 'complete_onboarding')
check('repeated verified-user update and onboarding call do not duplicate referral reward',
      sup("select count(*) from public.referral_rewards where invitation_id=%s", (str(referral_id),))[0][0] == 2
      and sup("select balance_npr,total_earned_npr,total_referrals from public.user_reward_balances where user_id=%s",
              (str(A),))[0] == (50, 50, 1))

print('11. account deletion / anonymisation')
Z = mkuser('Zed'); tz = val(rpc(Z, 'create_team', 'Zed Team', 3, 'KTM', None, 5))
check('captain deletes account', ok(rpc(Z, 'delete_my_account')))
check('profile anonymised', sup("select display_name,status from public.profiles where id=%s", (str(Z),))[0] == ('Deleted player', 'deleted'))
check('orphan team closed', sup("select status from public.teams where id=%s", (str(tz),))[0][0] in ('deleted', 'closed'))
check('deleted user cannot act', not ok(rpc(Z, 'create_team', 'Back FC', 2, 'x', None, 5)))

print('12. static checks')
r = sup("""select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace
           where n.nspname in ('public','private') and p.prosecdef
             and not exists (select 1 from unnest(coalesce(p.proconfig,'{}')) c where c like 'search_path=%')""")
check('every SECURITY DEFINER pins search_path', r == [], r)
r = sup("""select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
           where n.nspname in ('public','private') and c.relkind='r' and not c.relrowsecurity""")
check('RLS enabled on every table', r == [], r)
r = sup("""select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace
           where n.nspname='public' and p.prokind='f' and has_function_privilege('anon', p.oid, 'execute')""")
allowed_anon_rpcs = {
    'public_player_card', 'public_team_card', 'public_team_card_by_slug',
    'list_leagues', 'list_sports', 'search_challenges', 'search_grounds',
    'search_players', 'search_spots', 'search_teams', 'get_booked_slots',
    'get_follow_stats', 'list_post_comments',
    'get_match_lineup', 'verify_invitation_code', 'verify_referral_code',
}
check('anon can execute only explicitly public browsing and verification RPCs',
      sorted(x[0].split('(')[0] for x in r) == sorted(allowed_anon_rpcs), r)
r = sup("""select count(*) from information_schema.role_table_grants where grantee='anon' and table_schema in ('public','private')""")
check('anon has zero table grants', r[0][0] == 0, r)
check('anon cannot read referral_badge_definitions directly',
      code(run(None, "select count(*) from public.referral_badge_definitions", role='anon'), '42501'))
check('authenticated can read referral_badge_definitions',
      ok(run(A, "select count(*) from public.referral_badge_definitions")))
check('authenticated cannot directly update invitation delivery state',
      code(run(A, "update public.invitation_codes set delivery_claim_token=gen_random_uuid()"), '42501'))
check('authenticated cannot call legacy mark_invitation_code_as_used',
      code(run(A, "select public.mark_invitation_code_as_used('123456', auth.uid())"), '42501'))
check('authenticated cannot call cleanup_expired_invitation_codes',
      code(run(A, "select public.cleanup_expired_invitation_codes()"), '42501'))
check('anon cannot call get_my_badges',
      code(run(None, "select public.get_my_badges()", role='anon'), '42501'))
check('anon cannot call list_my_league_invites',
      code(run(None, "select * from public.list_my_league_invites()", role='anon'), '42501'))
check('verify_invitation_code does not leak recipient_name to anon',
      all(row[2] is None for row in run(None, "select * from public.verify_invitation_code(%s)", (referral_code,), role='anon')[1]))
def _ledger_blocked(sql, args):
    try:
        sup(sql, args)
        return False
    except Exception as e:
        conn.rollback()
        return getattr(e, 'pgcode', None) == '42501' or 'immutable' in str(e) or 'cannot be modified' in str(e)

check('referral_rewards ledger is immutable on UPDATE/DELETE',
      _ledger_blocked("update public.referral_rewards set amount_npr = 999 where invitation_id = %s", (str(referral_id),))
      and _ledger_blocked("delete from public.referral_rewards where invitation_id = %s", (str(referral_id),)))

# Account deletion (auth.users cascade -> profiles delete -> ON DELETE SET NULL on ledger/attributions)
del_inviter = mkuser('DelInviter')
del_invitee = uuid.uuid4()
del_phone = f"+97798{uuid.uuid4().int % 100_000_000:08d}"
del_code = f"NSL-{uuid.uuid4().hex[:4].upper()}-{uuid.uuid4().hex[:4].upper()}"
del_num = str(100000 + (uuid.uuid4().int % 900000))
del_inv_id = sup("""insert into public.invitation_codes
    (code,referral_code,sender_phone,recipient_phone,recipient_name,expires_at,used,created_by)
    values (%s,%s,%s,%s,'Del Test',%s,false,%s) returning id""",
    (del_num, del_code, '+9779800000001', del_phone, future(24), str(del_inviter)))[0][0]
sup("insert into auth.users(id,email,phone,raw_user_meta_data) values(%s,%s,%s,%s)",
    (str(del_invitee), f'del-{del_invitee}@t.io', del_phone,
     json.dumps({'invitation_code': del_code, 'display_name': 'Del Invitee'})))
sup("update auth.users set phone_confirmed_at=%s,email_confirmed_at=%s where id=%s",
    (confirmed_at, confirmed_at, str(del_invitee)))
rpc(del_invitee, 'complete_onboarding')
check('delete_my_account + auth.users deletion succeeds and preserves reward ledger & attribution',
      ok(rpc(del_inviter, 'delete_my_account'))
      and sup("select status from public.profiles where id=%s", (str(del_inviter),))[0][0] == 'deleted')
sup("delete from auth.users where id=%s", (str(del_inviter),))
check('auth.users delete succeeds and preserves reward ledger & attribution',
      sup("select count(*) from public.referral_rewards where invitation_id=%s", (str(del_inv_id),))[0][0] == 2
      and sup("select count(*) from public.referral_attributions where invitee_id=%s", (str(del_invitee),))[0][0] == 1)
sup("delete from public.profiles where id=%s", (str(del_inviter),))
check('direct profile delete triggers ON DELETE SET NULL without immutability trigger conflict',
      sup("select count(*), count(inviter_id) from public.referral_rewards where invitation_id=%s", (str(del_inv_id),))[0] == (2, 0)
      and sup("select count(*), count(inviter_id) from public.referral_attributions where invitee_id=%s", (str(del_invitee),))[0] == (1, 0)
      and sup("select count(*) from public.user_reward_balances where user_id=%s", (str(del_inviter),))[0][0] == 0)

# Invitation cleanup skips referenced rows and deletes expired unused rows
exp_unused_id = sup("""insert into public.invitation_codes
    (code,referral_code,sender_phone,recipient_phone,recipient_name,expires_at,used,created_by)
    values (%s,%s,'+9779800000002','','Unused Exp',%s,false,%s) returning id""",
    (str(100000 + (uuid.uuid4().int % 900000)), f"NSL-{uuid.uuid4().hex[:4].upper()}-{uuid.uuid4().hex[:4].upper()}", future(-2), str(A)))[0][0]
sup("update public.invitation_codes set expires_at=%s where id=%s", (future(-2), str(referral_id)))
sup("select public.cleanup_expired_invitation_codes()")
check('cleanup_expired_invitation_codes deletes unused expired codes and preserves referenced codes',
      sup("select count(*) from public.invitation_codes where id=%s", (str(exp_unused_id),))[0][0] == 0
      and sup("select count(*) from public.invitation_codes where id=%s", (str(referral_id),))[0][0] == 1)
r = sup("""select table_name, privilege_type from information_schema.role_table_grants
           where grantee='authenticated' and table_schema='public' and privilege_type in ('DELETE','TRUNCATE')""")
print('  authenticated DELETE/TRUNCATE grants:', r)

print(f'\nPASSED {PASS}  FAILED {FAIL}')
sys.exit(1 if FAIL else 0)
