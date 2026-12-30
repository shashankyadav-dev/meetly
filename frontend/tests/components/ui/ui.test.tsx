import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Avatar, Button, Chip, Input, Textarea } from '../../../src/components/ui'

describe('Button', () => {
  it('blocks clicks and form submission while loading, keeping its name', () => {
    const onClick = vi.fn()
    const onSubmit = vi.fn((event: { preventDefault: () => void }) =>
      event.preventDefault(),
    )
    const form = (loading: boolean) => (
      <form onSubmit={onSubmit}>
        <Button type="submit" loading={loading} onClick={onClick}>
          Save
        </Button>
      </form>
    )
    const { rerender } = render(form(true))
    const button = screen.getByRole('button', { name: 'Save' })

    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(onClick).not.toHaveBeenCalled()
    expect(onSubmit).not.toHaveBeenCalled()

    rerender(form(false))
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledOnce()
    expect(onSubmit).toHaveBeenCalledOnce()
  })
})

describe.each([
  ['Input', Input],
  ['Textarea', Textarea],
])('%s', (_name, Control) => {
  it('associates label, hint and error with the control', () => {
    const { rerender } = render(<Control label="Email" hint="Work address" />)
    const control = screen.getByRole('textbox', { name: 'Email' })
    expect(control).toHaveAccessibleDescription('Work address')
    expect(control).not.toHaveAttribute('aria-invalid')

    rerender(<Control label="Email" hint="Work address" error="Required" />)
    expect(control).toHaveAccessibleDescription('Required Work address')
    expect(control).toBeInvalid()
  })
})

describe('Chip', () => {
  it('exposes its selected state', () => {
    render(<Chip selected>30 min</Chip>)
    expect(
      screen.getByRole('button', { name: '30 min', pressed: true }),
    ).toBeInTheDocument()
  })
})

describe('Avatar', () => {
  it.each([
    ['Ada Lovelace', 'AL'],
    ['Ada King Lovelace', 'AL'],
    ['ada', 'A'],
  ])('shows initials for %s', (name, initials) => {
    render(<Avatar name={name} />)
    expect(screen.getByRole('img', { name })).toHaveTextContent(initials)
  })

  it('drops a broken image and retries when the source changes', () => {
    const { container, rerender } = render(<Avatar name="Ada" src="/a.png" />)
    const image = container.querySelector('img')
    if (!image) throw new Error('Expected an image')

    fireEvent.error(image)
    expect(container.querySelector('img')).toBeNull()

    rerender(<Avatar name="Ada" src="/b.png" />)
    expect(container.querySelector('img')).toHaveAttribute('src', '/b.png')
  })
})
