import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { preferences } from '../session/storage';

/** Small enough to upload on a phone signal and under the server's 10 MB limit, sharp enough to read. `Compatible` turns iPhone HEIC into JPEG. */
export const PHOTO: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  quality: 0.7,
  preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
};

export type Screen = 'capture' | 'send' | 'notice';

/** Null when the person does not let the app use the camera. */
export async function takePhoto(screen: Screen): Promise<ImagePicker.ImagePickerAsset[] | null> {
  if (!(await ImagePicker.requestCameraPermissionsAsync()).granted) return null;
  preferences.write('camera', screen);
  const result = await ImagePicker.launchCameraAsync(PHOTO);
  preferences.write('camera', '');
  return result.assets ?? [];
}

/** Android may close the app while the camera is open. The photo is handed over when the same screen opens again. */
export async function lostPhotos(screen: Screen): Promise<ImagePicker.ImagePickerAsset[]> {
  if (Platform.OS !== 'android' || preferences.read('camera') !== screen) return [];
  preferences.write('camera', '');
  const pending = await ImagePicker.getPendingResultAsync();
  return pending && 'assets' in pending ? (pending.assets ?? []) : [];
}
