import { useNavigate } from 'react-router-dom'
import Button from '../components/ui/Button'

export default function SuccessPage() {
  const navigate = useNavigate()

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="max-w-md w-full text-center">
        {/* Success icon */}
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
          <svg
            className="h-8 w-8 text-green-600"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2.5}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M5 13l4 4L19 7"
            />
          </svg>
        </div>

        {/* Message */}
        <h1 className="text-2xl font-bold text-gray-900 mb-3">
          保修登记资料已提交
        </h1>
        <p className="text-sm text-gray-600 mb-8">
          Your warranty registration has been submitted successfully. We will
          process your registration and contact you if any further information is
          needed.
        </p>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Button
            variant="default"
            size="lg"
            onClick={() => navigate('/warranty')}
          >
            Return to Form
          </Button>
        </div>
      </div>
    </div>
  )
}
