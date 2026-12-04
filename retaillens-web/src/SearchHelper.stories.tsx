import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { SearchHelper } from './SearchHelper';
const meta = {
  title: 'Search/SearchHelper',
  component: SearchHelper,
  args: { retailer: 'walmart', onSearch: fn() },
  decorators: [
    (Story) => (
      <div style={{ minHeight: 640, position: 'relative', transform: 'translateZ(0)' }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SearchHelper>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Collapsed: Story = {};
export const Conversation: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      canvas.getByRole('textbox', { name: 'Message RetailLens' }),
      'find running shoes',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Send message' }));
    await expect(args.onSearch).toHaveBeenCalledWith('running shoes');
    await expect(canvas.getByRole('region', { name: 'RetailLens chat' })).toBeVisible();
  },
};
