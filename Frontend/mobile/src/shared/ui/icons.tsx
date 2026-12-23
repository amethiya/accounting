import Svg, { Circle, Path, Rect } from 'react-native-svg';

export interface IconProps {
  color: string;
  size?: number;
}

function Icon({ color, size = 24, children }: IconProps & { children: React.ReactNode }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {children}
    </Svg>
  );
}

export const HomeIcon = (p: IconProps) => <Icon {...p}><Path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" /></Icon>;
export const ApprovalsIcon = (p: IconProps) => <Icon {...p}><Circle cx={12} cy={12} r={9} /><Path d="m8 12.5 2.8 2.8L16 9.5" /></Icon>;
export const BillsIcon = (p: IconProps) => <Icon {...p}><Path d="M5 3v18l2.3-1.5L9.7 21l2.3-1.5 2.3 1.5 2.4-1.5L19 21V3zM9 8h6M9 12h6" /></Icon>;
export const CameraIcon = (p: IconProps) => <Icon {...p}><Path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z" /><Circle cx={12} cy={13} r={4} /></Icon>;
export const AccountIcon = (p: IconProps) => <Icon {...p}><Circle cx={12} cy={8} r={4} /><Path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" /></Icon>;
export const BackIcon = (p: IconProps) => <Icon {...p}><Path d="M15 5l-7 7 7 7" /></Icon>;
export const ChevronIcon = (p: IconProps) => <Icon {...p}><Path d="M9 5l7 7-7 7" /></Icon>;
export const ShareIcon = (p: IconProps) => <Icon {...p}><Path d="M12 15V3M8 7l4-4 4 4M5 12v8h14v-8" /></Icon>;
export const ImageIcon = (p: IconProps) => <Icon {...p}><Rect x={3} y={4} width={18} height={16} rx={2} /><Circle cx={8.5} cy={9.5} r={1.5} /><Path d="m4 18 5-5 4 4 3-3 4 4" /></Icon>;
export const AlertIcon = (p: IconProps) => <Icon {...p}><Path d="M12 3 2 20h20zM12 10v4M12 17.5v.01" /></Icon>;
