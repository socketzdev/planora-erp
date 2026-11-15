import { Navigate, Route, Routes } from "react-router-dom"

import { AppShell } from "@/app/app-shell"
import { OverviewPage } from "@/features/overview/overview-page"
import { CompaniesPage } from "@/features/companies/companies-page"
import { FoodPage } from "@/features/food/food-page"
import { OrdersPage } from "@/features/food/orders-page"
import { SettingsPage } from "@/features/settings/settings-page"

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Navigate to="/overview" replace />} />
        <Route path="/overview" element={<OverviewPage />} />
        <Route path="/companies" element={<CompaniesPage />} />
        <Route path="/food" element={<FoodPage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/overview" replace />} />
      </Route>
    </Routes>
  )
}
