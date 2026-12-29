import { Image, StyleSheet, View } from 'react-native';
import { useAuth } from '../auth/context';
import type { Doctor } from '../data/types';
import { Avatar, colors } from './ui';

const demoPortrait = require('../../assets/doctor-demo-portrait.jpg');

export function DoctorPortrait({ doctor, size, featured = false }: {
  doctor: Doctor; size: number; featured?: boolean;
}) {
  const { isDemo } = useAuth();
  if (!isDemo || doctor.id !== '1') return <Avatar doctor={doctor} size={size} />;
  return <View style={[styles.frame, { width: size, height: size, borderRadius: featured ? 23 : size * .31 }]}>
    <Image source={demoPortrait} accessible={false} resizeMode="cover" style={styles.photo} />
  </View>;
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden', backgroundColor: colors.tint },
  photo: { width: '100%', height: '100%' },
});
