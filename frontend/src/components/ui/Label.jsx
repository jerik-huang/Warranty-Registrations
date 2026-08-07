import { forwardRef } from 'react'
import { cn } from '../../lib/utils'

/**
 * shadcn-style Label component.
 * A styled label for form fields.
 */
const Label = forwardRef(({ className, ...props }, ref) => {
  return (
    <label
      ref={ref}
      className={cn(
        'text-sm font-medium leading-none text-foreground peer-disabled:cursor-not-allowed peer-disabled:opacity-70',
        className
      )}
      {...props}
    />
  )
})
Label.displayName = 'Label'

export default Label
