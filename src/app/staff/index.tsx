import { Redirect } from 'expo-router';
import { useAuth } from '../../auth/context';
import { StaffDashboard } from '../../staff/StaffDashboard';
import { StaffProvider } from '../../staff/StaffProvider';

export default function StaffScreen() {
  const { account } = useAuth();
  if (!account) return <Redirect href="/login" />;
  if (!['receptionist', 'doctor', 'admin'].includes(account.role ?? 'patient')) return <Redirect href="/" />;
  return <StaffProvider key={account.id}><StaffDashboard /></StaffProvider>;
}
