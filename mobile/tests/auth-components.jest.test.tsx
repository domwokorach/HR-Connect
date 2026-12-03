import { render } from '@testing-library/react-native';
import { View } from '../src/components/ui/view';

describe('View', () => {
  it('renders an accessible React Native view with consumer styles', async () => {
    const screen = await render(<View testID="test-surface" accessible accessibilityLabel="Test surface" style={{ padding: 12 }} />);
    expect(screen.getByTestId('test-surface')).toHaveStyle({ backgroundColor: 'transparent', padding: 12 });
  });
});
