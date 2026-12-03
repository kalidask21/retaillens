import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { IconButton } from './IconButton';
const meta = {
  title: 'Controls/IconButton',
  component: IconButton,
  args: { label: 'Preferences', icon: 'settings', onClick: fn() },
} satisfies Meta<typeof IconButton>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Disabled: Story = { args: { disabled: true } };
export const Listening: Story = {
  args: { icon: 'mic', label: 'Stop voice input', className: 'chat-mic', 'aria-pressed': true },
};
