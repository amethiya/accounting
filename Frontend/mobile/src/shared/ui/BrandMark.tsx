import { useState } from 'react';
import { Image, View } from 'react-native';

import { Txt } from './index';
import { useBrand } from '../brand/store';

/** Whose app this is: the firm's uploaded logo and name, or the product's name. */
export function BrandMark({ small = false }: { small?: boolean }) {
  const { brand, logoUrl } = useBrand();
  const [broken, setBroken] = useState<string | null>(null);
  const size = small ? 28 : 48;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      {logoUrl && logoUrl !== broken ? (
        <Image source={{ uri: logoUrl }} style={{ width: size, height: size }} resizeMode="contain" accessible={false} onError={() => setBroken(logoUrl)} />
      ) : null}
      <View style={{ flexShrink: 1 }}>
        <Txt as={small ? 'heading' : 'title'}>{brand.name}</Txt>
      </View>
    </View>
  );
}
