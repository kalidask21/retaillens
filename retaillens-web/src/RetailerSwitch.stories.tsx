import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Retailer } from './api';
import { RetailerSwitch } from './RetailerSwitch';
const meta = {
  title: 'Controls/RetailerSwitch',
  component: RetailerSwitch,
  args: { value: 'walmart', onChange: fn() },
  render: function Interactive(args) {
    const [value, setValue] = useState<Retailer>(args.value);
    return (
      <RetailerSwitch
        value={value}
        onChange={(next) => {
          setValue(next);
          args.onChange(next);
        }}
      />
    );
  },
} satisfies Meta<typeof RetailerSwitch>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Walmart: Story = {};
export const Amazon: Story = { args: { value: 'amazon' } };
export const Target: Story = { args: { value: 'target' } };
export const KeyboardSelection: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('radio', { name: 'Walmart' }));
    await userEvent.keyboard('{ArrowRight}');
    await expect(canvas.getByRole('radio', { name: 'Amazon' })).toBeChecked();
  },
};
