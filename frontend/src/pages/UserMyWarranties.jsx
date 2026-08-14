import MyWarrantiesList from '../components/MyWarrantiesList'
import { useT } from '../i18n'

export default function UserMyWarranties() {
  const t = useT()
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-gray-900">
        {t('user.myWarrantiesTitle')}
      </h1>
      <MyWarrantiesList />
    </div>
  )
}
