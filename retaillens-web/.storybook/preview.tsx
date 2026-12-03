import type { Preview } from '@storybook/react-vite';
import '../src/style.css';

const preview: Preview = {
  globalTypes: {
    retailer: {
      description: 'Retailer theme',
      toolbar: { icon: 'paintbrush', items: ['walmart', 'amazon', 'target'] },
    },
  },
  initialGlobals: { retailer: 'walmart' },
  decorators: [
    (Story, context) => (
      <div className="app" data-theme={context.globals.retailer} style={{ padding: 24 }}>
        <Story />
      </div>
    ),
  ],
  parameters: { layout: 'fullscreen', a11y: { test: 'error' } },
  tags: ['autodocs'],
};
export default preview;
