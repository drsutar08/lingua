import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, Share, ScrollView, Switch, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Flag, IconButton, PBar, Txt } from './components';
import { Icon } from './icons';
import { useStore, useUI } from './store';
import { DEMO, useAuth } from './auth';
import { usePrefs } from './prefs';
import { LANGS, coursePct, unitOf } from './data';
import TipCard from './TipCard';
import { ACHIEVEMENTS, MAX_FREEZES, MAX_HEARTS, MAX_MEANING, MAX_WORD, cardKey, dueCards, heartsNow } from './game';
import { remindersSupported, requestPermission } from './reminders';
import { tutorUrl } from './TutorScreen';
import { daysLeft, social, weekKey, weeklyXp } from './social';
import { F, useT } from './theme';

function Sheet({ title, onClose, children, scroll }) {
  const T = useT();
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={{ flex: 1, backgroundColor: T.scrim }} onPress={onClose} accessibilityLabel="Close" />
        <View accessibilityViewIsModal style={{ backgroundColor: T.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 24 + insets.bottom, maxHeight: '85%', gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Txt w="b" size={18} accessibilityRole="header">{title}</Txt>
            <IconButton name="close" label="Close" onPress={onClose} />
          </View>
          {scroll ? <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 6 }} keyboardShouldPersistTaps="handled">{children}</ScrollView> : children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Chips({ options, value, onChange, label }) {
  const T = useT();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map(([v, text]) => {
        const on = value === v;
        return (
          <Pressable key={String(v)} onPress={() => onChange(v)} accessibilityRole="radio" accessibilityState={{ selected: on }}
            style={{ paddingVertical: 9, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1.5, borderColor: on ? T.accent : T.line, backgroundColor: on ? T.accentSoft : 'transparent' }}>
            <Txt w="sb" size={13} color={on ? T.accent : T.ink}>{text}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

function Row({ label, sub, value, onChange }) {
  const T = useT();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Txt w="sb">{label}</Txt>
        {sub ? <Txt size={12} color={T.muted} style={{ marginTop: 2 }}>{sub}</Txt> : null}
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label}
        trackColor={{ false: T.line, true: T.accent }} thumbColor="#fff" activeThumbColor="#fff" ios_backgroundColor={T.line} />
    </View>
  );
}

const pad = (n) => String(n).padStart(2, '0');
const fmtTime = (h, m) => `${((h + 11) % 12) + 1}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;

export function SettingsBody({ onClose = () => {} }) {
  const T = useT();
  const { S, setGoal, setGender, reset } = useStore();
  const { setOnboarded, signOut } = useAuth();
  const { prefs, set, osReduceMotion } = usePrefs();
  const ui = useUI();
  const [confirm, setConfirm] = useState(false);
  const [url, setUrl] = useState(prefs.tutorUrl);
  const [token, setToken] = useState(prefs.tutorToken || '');
  const r = prefs.reminder;
  const setReminder = async (patch) => {
    const next = { ...r, ...patch };
    if (patch.on) {
      const ok = await requestPermission();
      if (!ok) return ui.toast('Allow notifications in your phone settings to get reminders');
    }
    set('reminder', next);
    if (patch.on) ui.toast(`Daily reminder set for ${fmtTime(next.h, next.m)}`);
  };
  const step = (mins) => {
    const t = (r.h * 60 + r.m + mins + 1440) % 1440;
    setReminder({ h: Math.floor(t / 60), m: t % 60 });
  };
  const Step = ({ label, onPress, a11y }) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y}
      style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: T.soft, alignItems: 'center', justifyContent: 'center' }}>
      <Txt w="b" size={18}>{label}</Txt>
    </Pressable>
  );

  return (
    <>
      <Txt w="sb">Appearance</Txt>
      <Chips label="Appearance" value={prefs.theme} onChange={(v) => set('theme', v)} options={[['light', 'Light'], ['dark', 'Dark'], ['system', 'System']]} />

      <Txt w="sb" style={{ marginTop: 6 }}>Daily word goal</Txt>
      <Chips label="Daily word goal" value={S.goal} onChange={(n) => { setGoal(n); ui.toast(`Daily goal set to ${n} words`); }}
        options={[10, 20, 30, 50].map((n) => [n, `${n} words`])} />

      <Row label="Pronunciation guide" sub="Romaji, pinyin and romanized Korean and Hindi under each phrase" value={prefs.showRoman !== false} onChange={(v) => set('showRoman', v)} />

      <Txt w="sb" style={{ marginTop: 6 }}>Word forms</Txt>
      <Txt size={12.5} color={T.muted}>Hindi, French, Portuguese, Korean, Russian and Arabic change some words depending on who is speaking.</Txt>
      <Chips label="Word forms" value={S.gender === 'f' ? 'f' : 'm'} onChange={(g) => { setGender(g); ui.toast(g === 'f' ? 'Using feminine forms' : 'Using masculine forms'); }}
        options={[['f', 'Feminine'], ['m', 'Masculine']]} />

      <Txt w="sb" style={{ marginTop: 6 }}>Daily reminder</Txt>
      {remindersSupported ? (
        <>
          <Row label="Remind me to practise" sub={r.on ? `Every day at ${fmtTime(r.h, r.m)}, skipped once you’ve practised` : 'Off'} value={r.on} onChange={(v) => setReminder({ on: v })} />
          {r.on ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Step label="−" onPress={() => step(-30)} a11y="30 minutes earlier" />
              <Txt w="xb" size={18} style={{ minWidth: 100, textAlign: 'center' }} accessibilityLabel={`Reminder time ${fmtTime(r.h, r.m)}`}>{fmtTime(r.h, r.m)}</Txt>
              <Step label="+" onPress={() => step(30)} a11y="30 minutes later" />
            </View>
          ) : null}
        </>
      ) : (
        <Txt size={13} color={T.muted}>Reminders work in the phone app. Browsers don’t support scheduled notifications here.</Txt>
      )}

      <Txt w="sb" style={{ marginTop: 6 }}>Sound & feel</Txt>
      <Row label="Sound effects" value={prefs.sound} onChange={(v) => set('sound', v)} />
      <Row label="Haptic feedback" sub={Platform.OS === 'web' ? 'Phones only' : null} value={prefs.haptics} onChange={(v) => set('haptics', v)} />

      <Txt w="sb" style={{ marginTop: 6 }}>Accessibility</Txt>
      <Txt size={13} color={T.muted}>Text size</Txt>
      <Chips label="Text size" value={prefs.textScale} onChange={(v) => set('textScale', v)} options={[[0.9, 'Small'], [1, 'Default'], [1.15, 'Large'], [1.3, 'Extra large']]} />
      <Row label="Reduce motion" sub={osReduceMotion ? 'On in your device settings' : 'Turns off animations and confetti'} value={prefs.reduceMotion || osReduceMotion} onChange={(v) => set('reduceMotion', v)} />

      <Txt w="sb" style={{ marginTop: 6 }}>AI tutor server</Txt>
      <Txt size={12.5} color={T.muted}>Conversation practice talks to the tutor server in the project’s server folder. {Platform.OS === 'web' ? 'Leave empty to use http://localhost:8787.' : 'Use your computer’s address, for example http://192.168.1.20:8787.'}</Txt>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput value={url} onChangeText={setUrl} placeholder={tutorUrl({ tutorUrl: '' }) || 'http://192.168.1.20:8787'} placeholderTextColor={T.muted}
          autoCapitalize="none" autoCorrect={false} keyboardType="url" accessibilityLabel="AI tutor server address"
          style={{ flex: 1, fontFamily: F.r, fontSize: 14, color: T.ink, backgroundColor: T.soft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, outlineStyle: 'none' }} />
        <Pressable onPress={() => { set('tutorUrl', url.trim()); set('tutorToken', token.trim()); ui.toast('Tutor settings saved'); }} accessibilityRole="button"
          style={{ paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, backgroundColor: T.accent }}>
          <Txt w="b" size={13} color="#fff">Save</Txt>
        </Pressable>
      </View>
      <TextInput value={token} onChangeText={setToken} placeholder="Access token (only if the server needs one)" placeholderTextColor={T.muted}
        secureTextEntry autoCapitalize="none" autoCorrect={false} accessibilityLabel="AI tutor access token"
        style={{ fontFamily: F.r, fontSize: 14, color: T.ink, backgroundColor: T.soft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, outlineStyle: 'none' }} />

      <Txt w="sb" style={{ marginTop: 6 }}>Welcome tour</Txt>
      <View style={{ flexDirection: 'row' }}><Button title="Replay intro" variant="ghost" onPress={() => { onClose(); setOnboarded(false); }} /></View>
      <Txt w="sb" style={{ marginTop: 6 }}>Account</Txt>
      <Txt size={13} color={T.muted}>Signed in as {S.email}</Txt>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title="Change password" variant="ghost" onPress={() => { onClose(); setTimeout(() => ui.openSheet('password'), 50); }} />
        <Button title="Log out" variant="ghost" onPress={() => { onClose(); signOut(); }} />
      </View>
      <DeleteAccount email={S.email} onDone={onClose} />
      <Txt w="sb" style={{ marginTop: 6 }}>Reset progress</Txt>
      {confirm ? (
        <>
          <Txt size={13.5} color={T.muted}>This puts courses, XP and vocabulary back to the start. Continue?</Txt>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Keep progress" variant="ghost" onPress={() => setConfirm(false)} />
            <Button title="Reset" variant="bad" onPress={() => { reset(); onClose(); ui.go('home'); ui.toast('Progress reset'); }} />
          </View>
        </>
      ) : (
        <View style={{ flexDirection: 'row' }}><Button title="Reset progress" variant="ghost" onPress={() => setConfirm(true)} /></View>
      )}
    </>
  );
}

function Settings({ onClose }) {
  return <Sheet title="Settings" onClose={onClose} scroll><SettingsBody onClose={onClose} /></Sheet>;
}

function PasswordInput({ value, onChangeText, label, placeholder }) {
  const T = useT();
  return (
    <TextInput value={value} onChangeText={onChangeText} secureTextEntry placeholder={placeholder} placeholderTextColor={T.muted}
      autoCapitalize="none" autoCorrect={false} accessibilityLabel={label}
      style={{ fontFamily: F.r, fontSize: 15, color: T.ink, backgroundColor: T.soft, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, outlineStyle: 'none' }} />
  );
}

// Required by the App Store for apps that let people create an account
function DeleteAccount({ email, onDone }) {
  const T = useT();
  const { deleteAccount } = useAuth();
  const { S } = useStore();
  const { prefs } = usePrefs();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!open) return <View style={{ flexDirection: 'row' }}><Button title="Delete account" variant="ghost" onPress={() => setOpen(true)} /></View>;
  return (
    <View style={{ backgroundColor: T.badSoft, borderRadius: 14, padding: 14, gap: 10 }}>
      <Txt w="b" color={T.bad}>Delete your account?</Txt>
      <Txt size={13}>This permanently removes {email} and all of its progress from this device. It can’t be undone.</Txt>
      {email === DEMO.email ? <Txt size={12} color={T.muted}>The demo account is recreated with sample data the next time the app starts.</Txt> : null}
      <PasswordInput value={pw} onChangeText={setPw} label="Password to confirm deletion" placeholder="Enter your password to confirm" />
      {err ? <Txt w="sb" size={13} color={T.bad}>{err}</Txt> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title="Cancel" variant="ghost" onPress={() => { setOpen(false); setPw(''); setErr(null); }} />
        <Button title={busy ? 'Deleting…' : 'Delete forever'} variant="bad" disabled={!pw || busy} onPress={async () => {
          setBusy(true); setErr(null);
          try {
            await deleteAccount(pw);
            // Also leave the friends league, so the name and XP do not stay on the server (best effort)
            if (S.social) await social(prefs, 'leave', { id: S.social.id, secret: S.social.secret }).catch(() => {});
            onDone();
          } catch (e) { setErr(e.message); setBusy(false); }
        }} />
      </View>
    </View>
  );
}

function ChangePassword({ onClose }) {
  const T = useT();
  const { changePassword } = useAuth();
  const ui = useUI();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (next !== again) return setErr('The new passwords don’t match.');
    setBusy(true); setErr(null);
    try { await changePassword(cur, next); onClose(); ui.toast('Password changed'); } catch (e) { setErr(e.message); setBusy(false); }
  };
  return (
    <Sheet title="Change password" onClose={onClose}>
      <PasswordInput value={cur} onChangeText={setCur} label="Current password" placeholder="Current password" />
      <PasswordInput value={next} onChangeText={setNext} label="New password" placeholder="New password (at least 8 characters)" />
      <PasswordInput value={again} onChangeText={setAgain} label="Repeat new password" placeholder="Repeat new password" />
      {err ? <Txt w="sb" size={13} color={T.bad}>{err}</Txt> : null}
      <View style={{ flexDirection: 'row' }}><Button title={busy ? 'Saving…' : 'Change password'} disabled={!cur || !next || !again || busy} onPress={save} /></View>
    </Sheet>
  );
}

function Languages({ onClose }) {
  const T = useT();
  const { S, focusCourse } = useStore();
  const ui = useUI();
  return (
    <Sheet title="Your languages" onClose={onClose} scroll>
      {S.courses.map((c, i) => (
        <Pressable key={c.id} onPress={() => { focusCourse(c.id); onClose(); ui.go('learn'); }} accessibilityRole="button" accessibilityState={{ selected: i === 0 }}
          style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, borderWidth: i === 0 ? 2 : 1, borderColor: i === 0 ? T.accent : T.line, backgroundColor: i === 0 ? T.accentSoft : T.surface }, pressed && { opacity: 0.85 }]}>
          <Flag id={c.id} size={38} />
          <View style={{ flex: 1, gap: 6 }}>
            <Txt w="b" size={14.5}>{LANGS[c.id].course}</Txt>
            <PBar pct={coursePct(c)} height={5} />
          </View>
          <Txt w="b" size={12.5} color={i === 0 ? T.accent : T.muted}>{coursePct(c)}%</Txt>
        </Pressable>
      ))}
      <View style={{ flexDirection: 'row' }}><Button title="+  Add a language" variant="ghost" onPress={() => { onClose(); setTimeout(() => ui.openAddLanguage(), 50); }} /></View>
    </Sheet>
  );
}

function Tip({ arg, onClose }) {
  return (
    <Sheet title="Grammar tip" onClose={onClose} scroll>
      <TipCard lang={arg.id} unit={arg.unit} onDone={onClose} />
    </Sheet>
  );
}

function useTick(ms = 1000) {
  const [, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => setN((n) => n + 1), ms); return () => clearInterval(t); }, [ms]);
}

function Hearts({ onClose }) {
  const T = useT();
  const { S } = useStore();
  const ui = useUI();
  useTick();
  const h = heartsNow(S.hearts);
  const due = dueCards(S).length;
  const left = h.next ? `${Math.floor(h.next / 60000)}:${pad(Math.floor((h.next % 60000) / 1000))}` : null;
  return (
    <Sheet title="Hearts" onClose={onClose}>
      <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }} accessibilityLabel={`${h.n} of ${MAX_HEARTS} hearts`}>
        {Array.from({ length: MAX_HEARTS }, (_, k) => <Icon key={k} name="heart" size={34} color={k < h.n ? T.bad : T.line} />)}
      </View>
      <Txt w="b" size={16} style={{ textAlign: 'center' }}>{h.n === MAX_HEARTS ? 'Your hearts are full' : h.n === 0 ? 'You’re out of hearts' : `${h.n} of ${MAX_HEARTS} hearts`}</Txt>
      {left ? <Txt color={T.muted} style={{ textAlign: 'center' }}>Next heart in {left}</Txt> : null}
      <Txt size={13} color={T.muted}>Each mistake in a lesson costs a heart. Hearts refill one every 30 minutes. Review sessions are free and earn a heart back.</Txt>
      {h.n < MAX_HEARTS ? (
        <View style={{ flexDirection: 'row' }}>
          <Button title={due ? `Review ${due} words · +1 heart` : 'Practise old words · +1 heart'} onPress={() => { onClose(); ui.startReview(!due); }} />
        </View>
      ) : null}
    </Sheet>
  );
}

function Streak({ onClose }) {
  const T = useT();
  const { S } = useStore();
  return (
    <Sheet title="Your streak" onClose={onClose}>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <Icon name="flame" size={54} />
        <Txt w="xb" size={30}>{S.streak} day{S.streak === 1 ? '' : 's'}</Txt>
        <Txt color={T.muted}>Longest: {S.stats.maxStreak || S.streak} days</Txt>
      </View>
      <View style={{ backgroundColor: T.blueSoft, borderRadius: 16, padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Icon name="drop" size={28} color="#4B6BF0" />
        <View style={{ flex: 1 }}>
          <Txt w="b">Streak freezes: {S.freezes || 0} / {MAX_FREEZES}</Txt>
          <Txt size={12.5} color={T.muted} style={{ marginTop: 2 }}>A freeze is used automatically if you miss a day. Earn one every 7 days of streak, or by finishing all daily quests.</Txt>
        </View>
      </View>
    </Sheet>
  );
}

function AddCourse({ id, onClose }) {
  const T = useT();
  const { addCourse } = useStore();
  const ui = useUI();
  const L = LANGS[id];
  return (
    <Sheet title={`Add ${L.name}`} onClose={onClose}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Flag id={id} size={44} />
        <View style={{ flex: 1 }}>
          <Txt w="b" size={16}>{L.course}</Txt>
          <Txt size={12.5} color={T.muted}>{L.learners} learners</Txt>
        </View>
      </View>
      <View style={{ flexDirection: 'row' }}><Button title="Start from Unit 1" onPress={() => { addCourse(id, 0); onClose(); ui.toast(`${L.course} added`); }} /></View>
      <View style={{ flexDirection: 'row' }}><Button title="I know some · placement test" variant="ghost" onPress={() => { onClose(); ui.startPlacement(id); }} /></View>
    </Sheet>
  );
}

export function Badge({ a, earned, size = 58 }) {
  return (
    <LinearGradient colors={earned ? a.colors : ['#B9B6CC', '#8E8AA6']} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }}
      style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', opacity: earned ? 1 : 0.5 }}>
      <Icon name={a.icon} size={size * 0.42} color="#fff" />
    </LinearGradient>
  );
}

function Achievements({ onClose }) {
  const T = useT();
  const { S } = useStore();
  const n = ACHIEVEMENTS.filter((a) => S.earned[a.id]).length;
  return (
    <Sheet title={`Achievements · ${n} / ${ACHIEVEMENTS.length}`} onClose={onClose} scroll>
      {ACHIEVEMENTS.map((a) => {
        const [cur, goal] = a.prog(S);
        const got = !!S.earned[a.id];
        return (
          <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }} accessible accessibilityLabel={`${a.label}. ${a.desc}. ${got ? 'Earned' : `${Math.min(cur, goal)} of ${goal}`}`}>
            <Badge a={a} earned={got} size={50} />
            <View style={{ flex: 1, gap: 4 }}>
              <Txt w="b">{a.label}</Txt>
              <Txt size={12} color={T.muted}>{a.desc}</Txt>
              {got ? <Txt w="sb" size={12} color={T.good}>Earned {S.earned[a.id]}</Txt>
                   : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><PBar pct={(Math.min(cur, goal) / goal) * 100} style={{ flex: 1 }} /><Txt size={11.5} color={T.muted}>{Math.min(cur, goal)}/{goal}</Txt></View>}
            </View>
          </View>
        );
      })}
    </Sheet>
  );
}

function ListSheet({ title, sub, rows, onClose }) {
  const T = useT();
  return (
    <Sheet title={title} onClose={onClose}>
      {sub ? <Txt size={13.5} color={T.muted}>{sub}</Txt> : null}
      <ScrollView>
        {rows.map(([a, b], i) => (
          <View key={`${a}-${i}`} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: T.line }}>
            <Txt style={{ flexShrink: 1 }}>{a}</Txt>
            <Txt color={T.muted} style={{ textAlign: 'right', flexShrink: 1 }}>{b}</Txt>
          </View>
        ))}
      </ScrollView>
    </Sheet>
  );
}

// Saved words, plus a form to add your own. Added words join the review queue right away.
function Vocabulary({ onClose }) {
  const T = useT();
  const { S, addWord, removeWord } = useStore();
  const ui = useUI();
  const [adding, setAdding] = useState(false);
  const [lang, setLang] = useState(S.courses[0].id);
  const [word, setWord] = useState('');
  const [meaning, setMeaning] = useState('');
  const [err, setErr] = useState(null);
  const own = {};
  for (const [k, c] of Object.entries(S.srs)) if (c.custom) own[`${c.w}|${c.m}`] = k;
  const field = { fontFamily: F.r, fontSize: 15, color: T.ink, backgroundColor: T.surface, borderRadius: 12, borderWidth: 1.5, borderColor: T.line, paddingVertical: 11, paddingHorizontal: 14, outlineStyle: 'none' };

  const save = () => {
    const w = word.trim().replace(/\s+/g, ' ');
    const m = meaning.trim().replace(/\s+/g, ' ');
    if (!w || !m) return setErr('Enter the word and its meaning.');
    if (S.srs[cardKey(lang, w)]) return setErr('You already have that word.');
    addWord(lang, w, m);
    setWord(''); setMeaning(''); setErr(null);
    ui.toast(`Added ${w}. It is ready to review.`);
  };

  return (
    <Sheet title="My vocabulary" onClose={onClose}>
      <Txt size={13.5} color={T.muted}>{S.vocab.length} saved words and phrases</Txt>
      {adding ? (
        <View style={{ gap: 10 }}>
          {S.courses.length > 1 ? (
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {S.courses.map((c) => (
                <Pressable key={c.id} onPress={() => setLang(c.id)} accessibilityRole="button" accessibilityState={{ selected: lang === c.id }}
                  accessibilityLabel={LANGS[c.id].name}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 99, borderWidth: 1.5, borderColor: lang === c.id ? T.accent : T.line, backgroundColor: lang === c.id ? T.accentSoft : T.surface }}>
                  <Flag id={c.id} size={18} /><Txt size={13} w="sb">{LANGS[c.id].name}</Txt>
                </Pressable>
              ))}
            </View>
          ) : null}
          <TextInput value={word} onChangeText={setWord} maxLength={MAX_WORD} placeholder={`Word or phrase in ${LANGS[lang].name}`} placeholderTextColor={T.muted} accessibilityLabel="Word or phrase" autoCapitalize="none" style={field} />
          <TextInput value={meaning} onChangeText={setMeaning} maxLength={MAX_MEANING} placeholder="Meaning in English" placeholderTextColor={T.muted} accessibilityLabel="Meaning in English" onSubmitEditing={save} style={field} />
          {err ? <Txt size={13} color={T.bad}>{err}</Txt> : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Button title="Done" variant="ghost" onPress={() => { setAdding(false); setErr(null); }} /></View>
            <View style={{ flex: 1 }}><Button title="Add word" onPress={save} /></View>
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row' }}><Button title="+ Add your own word" onPress={() => setAdding(true)} /></View>
      )}
      <ScrollView>
        {S.vocab.map(([a, b], i) => {
          const key = own[`${a}|${b}`];
          return (
            <View key={`${a}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: T.line }}>
              <Txt style={{ flexShrink: 1 }}>{a}</Txt>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 }}>
                <Txt color={T.muted} style={{ textAlign: 'right', flexShrink: 1 }}>{b}</Txt>
                {key ? (
                  <Pressable onPress={() => removeWord(key)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${a}`}>
                    <Txt color={T.muted} size={18}>×</Txt>
                  </Pressable>
                ) : null}
              </View>
            </View>
          );
        })}
      </ScrollView>
    </Sheet>
  );
}

// Pick a topic for an open conversation with the AI tutor
const TOPICS = ['My day', 'Food and cooking', 'Travel', 'Hobbies', 'Work and study', 'Family and friends'];
function FreeChat({ onClose }) {
  const T = useT();
  const { S } = useStore();
  const ui = useUI();
  const [topic, setTopic] = useState(TOPICS[0]);
  const [custom, setCustom] = useState('');
  const course = S.courses[0];
  const start = () => {
    const t = (custom.trim() || topic).replace(/\s+/g, ' ').slice(0, 80);
    onClose();
    ui.openTutor(course.id, { title: 'Free chat', setup: t, unit: unitOf(course), free: true });
  };
  return (
    <Sheet title="Free chat" onClose={onClose} scroll>
      <Txt color={T.muted}>Chat about anything in {LANGS[course.id].name}. The tutor keeps to words you know, corrects you gently, and never runs out of things to say.</Txt>
      <Chips label="Topic" value={custom.trim() ? null : topic} onChange={(v) => { setTopic(v); setCustom(''); }} options={TOPICS.map((x) => [x, x])} />
      <TextInput value={custom} onChangeText={setCustom} maxLength={80} placeholder="Or type your own topic" placeholderTextColor={T.muted} accessibilityLabel="Your own topic" onSubmitEditing={start}
        style={{ fontFamily: F.r, fontSize: 15, color: T.ink, backgroundColor: T.surface, borderRadius: 12, borderWidth: 1.5, borderColor: T.line, paddingVertical: 11, paddingHorizontal: 14, outlineStyle: 'none' }} />
      <View style={{ flexDirection: 'row' }}><Button title="Start chatting" onPress={start} /></View>
    </Sheet>
  );
}

// Friends and weekly leagues: your friend code, friends, and this week's XP ranking
function League({ onClose }) {
  const T = useT();
  const { S, setSocial } = useStore();
  const { prefs } = usePrefs();
  const ui = useUI();
  const me = S.social;
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [name, setName] = useState((S.name || '').split(' ')[0]);
  const [code, setCode] = useState('');
  const [confirmLeave, setConfirmLeave] = useState(false);
  const field = { fontFamily: F.r, fontSize: 15, color: T.ink, backgroundColor: T.surface, borderRadius: 12, borderWidth: 1.5, borderColor: T.line, paddingVertical: 11, paddingHorizontal: 14, outlineStyle: 'none' };
  const auth = me ? { id: me.id, secret: me.secret } : null;

  const run = async (fn) => {
    setBusy(true); setErr(null);
    try { return await fn(); } catch (e) { setErr(e); return null; } finally { setBusy(false); }
  };
  const refresh = () => run(async () => {
    const v = await social(prefs, 'sync', { ...auth, week: weekKey(), xp: weeklyXp(S) });
    setData(v);
  });
  useEffect(() => { if (me) refresh(); }, []);

  const join = () => run(async () => {
    const j = await social(prefs, 'join', { name });
    setSocial({ id: j.id, secret: j.secret, code: j.code, name: j.name });
    const v = await social(prefs, 'sync', { id: j.id, secret: j.secret, week: weekKey(), xp: weeklyXp(S) });
    setData(v);
  });
  const addFriend = () => run(async () => {
    if (!code.trim()) throw new Error('Enter your friend’s code.');
    const v = await social(prefs, 'friend-add', { ...auth, code, week: weekKey() });
    setData(v); setCode('');
    ui.toast(`You and ${v.added} are now friends`);
  });
  const removeFriend = (friendId) => run(async () => { setData(await social(prefs, 'friend-remove', { ...auth, friendId, week: weekKey() })); });
  const leave = async () => {
    setBusy(true);
    try { await social(prefs, 'leave', auth); } catch (e) { if (e.offline) { setErr(e); setBusy(false); return; } }
    setSocial(null); setData(null); setConfirmLeave(false); setBusy(false);
  };
  const share = async () => {
    const msg = `Join my Bolchal league! My friend code is ${me.code}`;
    if (Platform.OS === 'web') {
      try { await navigator.clipboard.writeText(me.code); ui.toast('Friend code copied'); } catch { ui.toast(msg, 4000); }
    } else { Share.share({ message: msg }).catch(() => {}); }
  };

  const errBox = err ? (
    <View style={{ gap: 8 }}>
      <Txt size={13} color={T.bad}>{err.message}</Txt>
      {err.status === 401 ? <Button title="Leave league" variant="ghost" onPress={() => { setSocial(null); setData(null); setErr(null); }} />
        : err.offline && me ? <Button title="Try again" variant="ghost" onPress={refresh} /> : null}
    </View>
  ) : null;

  if (!me) {
    return (
      <Sheet title="Friends league" onClose={onClose} scroll>
        <Txt color={T.muted}>Compete with friends on weekly XP. Finish a week in first place to move up a league.</Txt>
        <Txt size={12.5} color={T.muted}>Joining shares only your display name and weekly XP with your friends. You can leave any time.</Txt>
        <TextInput value={name} onChangeText={setName} maxLength={20} placeholder="Display name" placeholderTextColor={T.muted} accessibilityLabel="Display name" onSubmitEditing={join} style={field} />
        {errBox}
        <View style={{ flexDirection: 'row' }}><Button title={busy ? 'Joining…' : 'Join the league'} disabled={busy || !name.trim()} onPress={join} /></View>
      </Sheet>
    );
  }

  const rows = data?.rows || [];
  const r = data?.result;
  return (
    <Sheet title="Friends league" onClose={onClose} scroll>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: T.accentSoft, borderRadius: 16, padding: 14 }}>
        <View>
          <Txt size={12} color={T.muted}>{data ? `${data.me.tierName} league` : 'League'}</Txt>
          <Txt w="xb" size={20}>{weeklyXp(S)} XP this week</Txt>
          <Txt size={12} color={T.muted}>{daysLeft()} {daysLeft() === 1 ? 'day' : 'days'} left</Txt>
        </View>
        <Pressable onPress={share} accessibilityRole="button" accessibilityLabel={`Your friend code is ${me.code.split('').join(' ')}. Copy or share it.`} style={{ alignItems: 'flex-end' }}>
          <Txt size={12} color={T.muted}>Your friend code</Txt>
          <Txt w="xb" size={20} color={T.accent} style={{ letterSpacing: 2 }}>{me.code}</Txt>
          <Txt size={12} color={T.accent}>{Platform.OS === 'web' ? 'Tap to copy' : 'Tap to share'}</Txt>
        </Pressable>
      </View>
      {r ? (
        <Txt size={13} color={r.change === 'up' ? T.good : r.change === 'down' ? T.bad : T.muted}>
          Last week: {r.rank === 1 ? '1st' : r.rank === 2 ? '2nd' : r.rank === 3 ? '3rd' : `${r.rank}th`} of {r.size} with {r.xp} XP
          {r.change === 'up' ? ` · moved up to ${r.tierName}` : r.change === 'down' ? ` · moved down to ${r.tierName}` : ''}
        </Txt>
      ) : null}
      {errBox}
      <View accessibilityLabel="This week's ranking">
        {rows.map((p) => (
          <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: T.line, backgroundColor: p.you ? T.accentSoft : 'transparent', borderRadius: p.you ? 10 : 0 }}>
            <Txt w="xb" size={15} color={p.rank === 1 ? T.accent : T.muted} style={{ width: 24 }}>{p.rank}</Txt>
            <Txt w={p.you ? 'b' : 'r'} style={{ flex: 1 }} numberOfLines={1}>{p.name}{p.you ? ' (you)' : ''}</Txt>
            <Txt w="b">{p.xp} XP</Txt>
            {!p.you ? (
              <Pressable onPress={() => removeFriend(p.id)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${p.name}`}>
                <Txt color={T.muted} size={18}>×</Txt>
              </Pressable>
            ) : null}
          </View>
        ))}
        {data && rows.length === 1 ? <Txt color={T.muted} style={{ paddingVertical: 12 }}>Add a friend with their code to start a league.</Txt> : null}
        {!data && !err ? <Txt color={T.muted} style={{ paddingVertical: 12 }}>Loading…</Txt> : null}
      </View>
      <View style={{ gap: 8 }}>
        <Txt w="sb" size={13}>Add a friend</Txt>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <TextInput value={code} onChangeText={(v) => setCode(v.toUpperCase())} maxLength={6} autoCapitalize="characters" autoCorrect={false} placeholder="Friend code" placeholderTextColor={T.muted}
            accessibilityLabel="Friend code" onSubmitEditing={addFriend} style={[field, { flex: 1, letterSpacing: 2 }]} />
          <View><Button title="Add" disabled={busy || code.trim().length < 6} onPress={addFriend} /></View>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Button title={busy ? 'Updating…' : 'Refresh'} variant="ghost" disabled={busy} onPress={refresh} /></View>
      </View>
      {confirmLeave ? (
        <View style={{ gap: 8 }}>
          <Txt size={13} color={T.muted}>This removes you and your weekly XP from the league. Your friends will no longer see you.</Txt>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Button title="Stay" variant="ghost" onPress={() => setConfirmLeave(false)} /></View>
            <View style={{ flex: 1 }}><Button title="Leave league" onPress={leave} /></View>
          </View>
        </View>
      ) : (
        <Pressable onPress={() => setConfirmLeave(true)} accessibilityRole="button" style={{ alignSelf: 'center', padding: 6 }}>
          <Txt size={13} color={T.muted}>Leave league</Txt>
        </Pressable>
      )}
    </Sheet>
  );
}

function EditProfile({ onClose }) {
  const T = useT();
  const { S, saveProfile } = useStore();
  const { rename } = useAuth();
  const ui = useUI();
  const [name, setName] = useState(S.name);
  const input = { fontFamily: F.r, fontSize: 15, color: T.ink, backgroundColor: T.soft, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 };
  return (
    <Sheet title="Edit profile" onClose={onClose}>
      <Txt size={13} color={T.muted}>Name</Txt>
      <TextInput value={name} onChangeText={setName} style={input} accessibilityLabel="Name" />
      <Txt size={13} color={T.muted}>Email</Txt>
      <TextInput value={S.email} editable={false} style={[input, { color: T.muted }]} accessibilityLabel="Email (used to log in)" />
      <Txt size={12} color={T.muted}>Your email is your login and can’t be changed here.</Txt>
      <View style={{ flexDirection: 'row', marginTop: 4 }}>
        <Button title="Save" onPress={() => {
          if (!name.trim()) return ui.toast('Enter a name to save');
          saveProfile(name.trim()); rename(name.trim()); onClose(); ui.toast('Profile saved');
        }} />
      </View>
    </Sheet>
  );
}

export default function Sheets({ name, arg, onClose }) {
  const { S } = useStore();
  if (name === 'settings') return <Settings onClose={onClose} />;
  if (name === 'profile') return <EditProfile onClose={onClose} />;
  if (name === 'password') return <ChangePassword onClose={onClose} />;
  if (name === 'languages') return <Languages onClose={onClose} />;
  if (name === 'tip') return <Tip arg={arg} onClose={onClose} />;
  if (name === 'hearts') return <Hearts onClose={onClose} />;
  if (name === 'streak') return <Streak onClose={onClose} />;
  if (name === 'addCourse') return <AddCourse id={arg} onClose={onClose} />;
  if (name === 'achievements') return <Achievements onClose={onClose} />;
  if (name === 'vocab') return <Vocabulary onClose={onClose} />;
  if (name === 'league') return <League onClose={onClose} />;
  if (name === 'freeChat') return <FreeChat onClose={onClose} />;
  if (name === 'saved') return <ListSheet title="Saved lessons" rows={S.saved.map((s) => [s, 'Saved'])} onClose={onClose} />;
  return null;
}
