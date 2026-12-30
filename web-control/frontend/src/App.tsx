import { ControlPanel } from './components/layout/ControlPanel';
import { useRobotControl } from './hooks/useRobotControl';

export default function App() {
  const control = useRobotControl();
  return <ControlPanel control={control} />;
}
