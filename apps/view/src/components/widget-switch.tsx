import { Switch } from 'antd';
import { ThemedText } from './text';

type WidgetSwitchProps = {
  label?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
};

export const WidgetSwitch = ({
  label,
  checked,
  onChange,
}: WidgetSwitchProps) => (
  <div className="absolute top-[25px] right-[25px] z-2 flex flex-row items-center gap-[15px]">
    <ThemedText>{label}</ThemedText>
    <Switch checked={checked} onChange={onChange} title={label} />
  </div>
);
