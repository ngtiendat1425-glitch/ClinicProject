import { Link, router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '../../auth/AuthProvider';
import { PasswordField } from '../../components/auth/PasswordField';
import { ClinicPhoto } from '../../components/ClinicPhoto';
import { Button, Card, colors, Field, Icon, Notice, Screen } from '../../components/ui';
import { isDemoEnabled } from '../../services/api';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import type { UserRole } from '../../auth/types';

const demoRoles: { role: UserRole; label: string }[] = [
  { role: 'patient', label: 'Khách hàng' }, { role: 'receptionist', label: 'Lễ tân' },
  { role: 'doctor', label: 'Bác sĩ' }, { role: 'admin', label: 'Quản trị viên' },
];

export default function LoginScreen() {
  const { preview } = useLocalSearchParams<{ preview?: string }>();
  const showPreview = isDemoEnabled && preview === '1';
  const { login, enterDemo, ready, busy, storageError } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [action, setAction] = useState<'login' | 'demo' | null>(null);
  const [demoRole, setDemoRole] = useState<UserRole>('patient');
  const pending = useRef(false);
  const blocked = !ready || busy || action !== null;

  async function submit(kind: 'login' | 'demo') {
    if (pending.current || blocked) return;
    pending.current = true;
    setAction(kind);
    setError('');
    try {
      const result = kind === 'login' ? await login({ identifier, password }) : await enterDemo(demoRole);
      if (!result.ok) { setError(result.error); return; }
      setPassword('');
      router.replace(kind === 'demo' && demoRole !== 'patient' ? '/staff' : '/');
    } catch {
      setError('Chưa thể mở tài khoản. Vui lòng thử lại.');
    } finally {
      pending.current = false;
      setAction(null);
    }
  }

  return (
    <Screen style={styles.screen}>
      <View style={styles.brandRow}>
        <View style={styles.mark}><FontAwesome5 name="tooth" size={18} color={colors.white} /></View>
        <Text style={styles.brandName}>Nha khoa An Tâm</Text>
        <Link href="/support" asChild>
          <Pressable accessibilityRole="link" accessibilityLabel="Trợ giúp" style={styles.help}>
            <Icon name="help-circle-outline" size={23} color={colors.primary} />
          </Pressable>
        </Link>
      </View>
      <View style={styles.cover}>
        <View style={styles.coverCopy}>
          <Icon name="calendar-outline" size={24} color="#BEEBDD" />
          <Text style={styles.coverTitle}>Chăm sóc nụ cười của bạn</Text>
        </View>
        <View style={styles.coverPhoto}><ClinicPhoto /></View>
      </View>
      <Card style={styles.form}>
        <Text accessibilityRole="header" style={styles.title}>Chào bạn trở lại</Text>
        <Field
          label="Số điện thoại hoặc email"
          value={identifier}
          onChangeText={(value) => { setIdentifier(value); setError(''); }}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          importantForAutofill="yes"
          editable={!blocked}
          maxLength={254}
          placeholder="Nhập số điện thoại hoặc email"
        />
        <PasswordField label="Mật khẩu" value={password} onChangeText={(value) => { setPassword(value); setError(''); }} mode="current-password" editable={!blocked} onSubmitEditing={() => void submit('login')} />
        {error ? <Notice tone="error">{error}</Notice> : null}
        {storageError ? <Notice tone="error">{storageError}</Notice> : null}
        <Button title="Đăng nhập" onPress={() => void submit('login')} loading={action === 'login'} disabled={blocked} icon="arrow-forward-outline" />
      </Card>
      <View style={styles.signup}>
        <Text style={styles.secondaryText}>Bạn chưa có tài khoản?</Text>
        <Link href="/register" asChild>
          <Pressable accessibilityRole="link" disabled={blocked} style={styles.linkArea}><Text style={styles.linkText}>Đăng ký</Text></Pressable>
        </Link>
      </View>
      {showPreview ? <Card>
        <Text style={styles.previewTitle}>Kiểm thử nội bộ</Text>
        <View style={styles.roles}>{demoRoles.map(({ role, label }) => <Pressable key={role} accessibilityRole="button"
          accessibilityState={{ selected: demoRole === role }} disabled={blocked} onPress={() => setDemoRole(role)}
          style={[styles.role, demoRole === role && styles.selectedRole]}><Text style={[styles.roleLabel, demoRole === role && styles.selectedLabel]}>{label}</Text></Pressable>)}</View>
        <Button title="Mở phiên kiểm thử" variant="secondary" onPress={() => void submit('demo')} loading={action === 'demo'} disabled={blocked} />
      </Card> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { maxWidth: 490, paddingTop: 14, gap: 18 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  help: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  cover: { flexDirection: 'row', minHeight: 164, alignItems: 'stretch', borderRadius: 23, backgroundColor: colors.deep, overflow: 'hidden' },
  coverCopy: { flex: 1.15, minWidth: 0, paddingVertical: 18, paddingHorizontal: 15, gap: 8, justifyContent: 'center' },
  coverPhoto: { flex: 1, overflow: 'hidden', backgroundColor: colors.tint },
  mark: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  brandName: { flex: 1, color: colors.ink, fontSize: 17, fontWeight: '800' },
  coverTitle: { color: colors.white, fontSize: 24, lineHeight: 28, fontWeight: '800', letterSpacing: -.5 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '800', letterSpacing: -.5, color: colors.ink, marginBottom: 3 },
  roles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  role: { flexBasis: '46%', flexGrow: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center',
    paddingVertical: 10, paddingHorizontal: 8, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  selectedRole: { backgroundColor: colors.tint, borderColor: colors.primary },
  roleLabel: { fontSize: 13, color: colors.muted, fontWeight: '600', textAlign: 'center' },
  selectedLabel: { color: colors.primary },
  form: { gap: 14, padding: 17 },
  previewTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  signup: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, flexWrap: 'wrap' },
  secondaryText: { color: colors.muted, fontSize: 13 },
  linkArea: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 5 },
  linkText: { color: colors.primary, fontSize: 13, fontWeight: '800' },
});
