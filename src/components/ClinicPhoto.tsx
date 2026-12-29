import { Image, StyleSheet } from 'react-native';

const clinicCare = require('../../assets/clinic-care.jpg');

export function ClinicPhoto() {
  return <Image source={clinicCare} accessible={false} resizeMode="cover" style={styles.photo} />;
}

const styles = StyleSheet.create({
  // Fill the frame without contributing to the height of its row.
  photo: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
});
