import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { Button } from './Button.js';
import { FormActions } from './FormLayout.js';
import { renderWithText } from '../testing/renderWithText.js';

describe('FormActions', () => {
  it('keeps only the main button beside "More options" on a phone when there are more than two', async () => {
    renderWithText(
      <FormActions
        start={<Button>Cancel</Button>}
        end={
          <>
            <Button>Save draft</Button>
            {null}
            <Button>Save and post</Button>
          </>
        }
      />,
    );
    const bar = screen.getByText('Save and post').parentElement!;
    expect(bar.className).toContain(':not(:last-child)]:hidden');
    await userEvent.click(screen.getByRole('button', { name: 'More options' }));
    expect(bar.className).not.toContain(':not(:last-child)]:hidden');
    expect(screen.getByRole('button', { name: 'Fewer options' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('shows two buttons as they are', () => {
    renderWithText(<FormActions start={<Button>Cancel</Button>} end={<Button>Save</Button>} />);
    expect(screen.queryByRole('button', { name: 'More options' })).not.toBeInTheDocument();
  });
});
