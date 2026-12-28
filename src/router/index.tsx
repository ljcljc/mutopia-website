import { createBrowserRouter, Navigate } from "react-router-dom";
import Layout from "@/components/layout/Layout";
import AccountLayout from "@/components/layout/AccountLayout";
import PetHome from "@/components/landing/PetHome";
import Home from "@/pages/Home";
import Booking from "@/pages/Booking";
import { useBookingStore } from "@/components/booking/bookingStore";
import RequestsPage from "@/modules/grooming/RequestsPage";
import BookingHealthInfo from "@/pages/account/BookingHealthInfo";
import HowItWorks from "@/pages/HowItWorks";
import PaymentSuccess from "@/pages/PaymentSuccess";
import PaymentFail from "@/pages/PaymentFail";
import Companion from "@/pages/account/Companion";
import PetCompanionPreview from "@/pages/account/PetCompanionPreview";
import CareHistoryPreview from "@/pages/account/CareHistoryPreview";
import LocalOffers from "@/pages/account/LocalOffers";
import StoreQR from "@/pages/StoreQR";
import StoreCheckIn from "@/pages/StoreCheckIn";
import StoreVisitInspection from "@/pages/StoreVisitInspection";
import StoreVisitComplete from "@/pages/StoreVisitComplete";
import GroomerPhotoHealthInspectionPage from "@/modules/groomer/pages/GroomerPhotoHealthInspectionPage";
import { customerAccountRoutes } from "@/modules/customer/routes";
import { groomerRoutes } from "@/modules/groomer/routes";
import PartnerTypeSelection from "@/modules/partner/PartnerTypeSelection";
import PartnerWorkspace from "@/modules/partner/PartnerWorkspace";
import PartnerSetup from "@/modules/partner/PartnerSetup";
import { isPreviewEnvironment } from "@/lib/previewEnvironment";

// Existing orders and in-progress edits must continue in the original wizard.
function BookingEntry() {
  const editing = useBookingStore(s => s.editingBookingId);
  const step = useBookingStore(s => s.currentStep);
  const pet = useBookingStore(s => s.selectedPetId);
  if (editing || step > 1) return <Booking />;
  return <Navigate replace to={"/grooming/requests?tab=home" + (pet ? "&pet=" + pet : "")} />;
}

export const router = createBrowserRouter([
  {
    path: "/",
    element: <Layout />,
    children: [
      {
        index: true,
        element: <PetHome />,
      },
      {
        path: "grooming",
        element: <Home />,
      },
      {
        path: "partner/join",
        element: <PartnerTypeSelection />,
      },
      {
        path: "partner/setup",
        element: <PartnerSetup />,
      },
      {
        path: "partner/workspace",
        element: <PartnerWorkspace />,
      },
      {
        path: "preview/pet-companion",
        element: isPreviewEnvironment ? <PetCompanionPreview /> : <Navigate to="/" replace />,
      },
      {
        path: "preview/medical-visit",
        element: isPreviewEnvironment ? <Companion previewMode initialScenario="medical" /> : <Navigate to="/" replace />,
      },
      {
        path: "preview/care-history",
        element: isPreviewEnvironment ? <CareHistoryPreview /> : <Navigate to="/" replace />,
      },
      {
        path: "preview/local-offers",
        element: isPreviewEnvironment ? <LocalOffers previewMode /> : <Navigate to="/" replace />,
      },
      {
        path: "grooming/requests", element: <RequestsPage />,
      },
      {
        path: "booking",
        element: <BookingEntry />,
      },
      {
        path: "health-form/:bookingId",
        element: <BookingHealthInfo />,
      },
      {
        path: "care-passport/:petId",
        element: <BookingHealthInfo />,
      },
      {
        path: "how-it-works",
        element: <HowItWorks />,
      },
      {
        path: "grooming/store-qr",
        element: <StoreQR />,
      },
      {
        path: "grooming/check-in",
        element: <StoreCheckIn />,
      },
      {
        path: "grooming/check-in/inspection",
        element: <StoreVisitInspection />,
      },
      {
        path: "grooming/check-in/complete",
        element: <StoreVisitComplete />,
      },
      {
        path: "grooming/check-in/:bookingId/inspection",
        element: <GroomerPhotoHealthInspectionPage />,
      },
      {
        path: "/success",
        element: <PaymentSuccess />,
      },
      {
        path: "/fail",
        element: <PaymentFail />,
      },
    ],
  },
  {
    path: "/account",
    element: <AccountLayout />,
    children: [
      {
        index: true,
        element: <Navigate to={window.matchMedia("(max-width: 639px)").matches ? "/account/companion" : "/account/dashboard"} replace />,
      },
      ...customerAccountRoutes,
    ],
  },
  ...groomerRoutes,
]);
