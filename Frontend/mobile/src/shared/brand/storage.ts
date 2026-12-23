import { File, Paths } from 'expo-file-system';

/** The last brand shown, kept as a small file on the phone so the app opens in the right look. It holds nothing private. */
const file = () => new File(Paths.document, 'brand.json');

export const brandStorage = {
  read: (): string | null => (file().exists ? file().textSync() : null),
  write: (value: string): void => {
    const target = file();
    target.create({ overwrite: true });
    target.writeSync(value);
  },
  clear: (): void => {
    if (file().exists) file().delete();
  },
};
