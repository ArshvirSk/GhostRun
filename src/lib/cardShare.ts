import { RefObject } from 'react';
import { Share } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';

export async function captureCardPng(ref: RefObject<any>): Promise<string | null> {
  try {
    if (!ref.current) return null;
    return await captureRef(ref.current, {
      format: 'png',
      quality: 0.95,
    });
  } catch {
    return null;
  }
}

export async function shareCapturedCard(options: {
  cardRef: RefObject<any>;
  dialogTitle: string;
  fallbackTitle: string;
  fallbackMessage: string;
}): Promise<boolean> {
  try {
    const imgUri = await captureCardPng(options.cardRef);
    const isAvailable = await Sharing.isAvailableAsync();
    if (imgUri && isAvailable) {
      await Sharing.shareAsync(imgUri, {
        mimeType: 'image/png',
        dialogTitle: options.dialogTitle,
      });
      return true;
    }
  } catch {
    // fallback to text share below
  }

  try {
    await Share.share({
      title: options.fallbackTitle,
      message: options.fallbackMessage,
    });
    return true;
  } catch {
    return false;
  }
}

export async function saveCapturedCardPng(
  cardRef: RefObject<any>,
  filename: string,
): Promise<boolean> {
  try {
    const imgUri = await captureCardPng(cardRef);
    if (!imgUri) return false;
    const src = new File(imgUri);
    const dest = new File(Paths.document, filename);
    src.copy(dest);
    return true;
  } catch {
    return false;
  }
}
