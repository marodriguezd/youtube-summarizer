import type { Meta, StoryObj } from "@storybook/react-vite";

import { BrandMark } from "./brand-mark";

// BrandMark: la pastilla de la marca (play + tres puntos menta sobre
// el CTA), en sus dos tamaños de croma: 42 en el rail, 32 en la
// cabecera.

const meta = {
  title: "Components/BrandMark",
  component: BrandMark,
  decorators: [
    (Story) => (
      <div className="flex items-end gap-4 bg-background p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BrandMark>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Tamanos: Story = {
  render: () => (
    <>
      <BrandMark size={42} />
      <BrandMark size={32} />
    </>
  ),
};
