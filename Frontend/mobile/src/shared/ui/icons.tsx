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
export const PapersIcon = (p: IconProps) => <Icon {...p}><Path d="M6 3h8l5 5v13H6zM14 3v5h5M9 13h7M9 17h5" /></Icon>;
export const ReportsIcon = (p: IconProps) => <Icon {...p}><Path d="M4 20h16M7 16v-5M12 16V6M17 16v-8" /></Icon>;
export const TasksIcon = (p: IconProps) => <Icon {...p}><Path d="m4 6 1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M12 6.5h8M12 12.5h8M12 18.5h8" /></Icon>;
export const BellIcon = (p: IconProps) => <Icon {...p}><Path d="M6 10a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20.5a2.2 2.2 0 0 0 4 0" /></Icon>;
export const FileIcon = (p: IconProps) => <Icon {...p}><Path d="M12 16V5M8 9l4-4 4 4M5 15v5h14v-5" /></Icon>;
export const LockIcon = (p: IconProps) => <Icon {...p}><Rect x={5} y={11} width={14} height={10} rx={2} /><Path d="M8 11V7.5a4 4 0 0 1 8 0V11" /></Icon>;
export const CheckIcon = (p: IconProps) => <Icon {...p}><Path d="m5 12.5 4.5 4.5L19 7.5" /></Icon>;
export const PlusIcon = (p: IconProps) => <Icon {...p}><Path d="M12 5v14M5 12h14" /></Icon>;
export const RupeeIcon = (p: IconProps) => <Icon {...p}><Path d="M7 4h10M7 8h10M7 4c6 0 7 8 0 8l7 8" /></Icon>;
export const NoticeIcon = (p: IconProps) => <Icon {...p}><Path d="M5 3h14v18H5zM9 8h6M12 12v3M12 18v.01" /></Icon>;
export const SendIcon = (p: IconProps) => <Icon {...p}><Path d="M21 3 10 14M21 3l-7 18-4-7-7-4z" /></Icon>;
export const FirmIcon = (p: IconProps) => <Icon {...p}><Path d="M4 21V5l8-2v18M12 8h8v13M2 21h20M7.5 8v.01M7.5 12v.01M7.5 16v.01M16 12v.01M16 16v.01" /></Icon>;
export const PeopleIcon = (p: IconProps) => <Icon {...p}><Circle cx={9} cy={8} r={3.5} /><Path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5M15.5 5a3.5 3.5 0 0 1 0 6.5M18 15c2.200.8 3.500 2.600 3.500 5" /></Icon>;
export const PhoneIcon = (p: IconProps) => <Icon {...p}><Path d="M5 3h4l2 5-2.500 1.500a12 12 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z" /></Icon>;
