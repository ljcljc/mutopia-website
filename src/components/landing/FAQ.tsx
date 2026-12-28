import { useSiteText } from "@/i18n/language";
import { CustomAccordion } from "@/components/common";

export default function FAQ() {
  const tx = useSiteText();
  const faqs = [
    {
      question: "Do I need to provide parking for At-Your-Door service?",
      answer:
        "Yes. Both our Mobile Van and In-Home options require the groomer to drive to your location, so accessible legal parking (such as a driveway, visitor spot, or nearby street parking) must be available. If parking isn't available, we won't be able to complete an At-Your-Door visit—instead, you're welcome to book a visit at one of our partner salons.",
    },
    {
      question: "How is pricing calculated?",
      answer:
        "Pricing is based on your pet's breed, size, coat condition, and the service you choose (Bath & Brush or Full Grooming). Your post-session check and Care Summary are always included at $0 extra cost.",
    },
    {
      question: "How does the booking process work?",
      answer:
        "You can book online through Mutopia for either At-Your-Door grooming or a partner salon visit. After you submit a booking, the groomer will confirm or adjust the appointment time with you online—once confirmed, your slot is locked in. For At-Your-Door visits, you'll receive a notification when the groomer starts traveling to you, and they will check in on the platform upon arrival.",
    },
    {
      question: "Is there a check before the service starts?",
      answer:
        "Yes. Before starting, the groomer performs a brief pre-service check to verify your pet's size, weight, coat condition, and temperament, and confirms the final price with you.",
    },
    {
      question: "Can the price change if my pet has special coat or handling needs?",
      answer:
        "Online estimates are based on the details you provide. If your pet's actual condition differs significantly—such as severe matting, a larger size or weight than listed, heavy coat buildup, or high sensitivity/senior care needs—a price adjustment may apply. The groomer will always discuss any change with you and get your approval before starting.",
    },
    {
      question: "What does the post-session check cover, and how is it recorded?",
      answer:
        "Once your pet is clean and dry (after either a bath or a full groom), the groomer performs a routine, non-medical check covering their coat, skin, eyes, ears, nose, mouth, paws, and overall body condition. They take photos and log detailed notes, which are submitted to our platform—where AI organizes and analyzes the records to generate your Care Summary.",
    },
    {
      question: "Do I receive a summary after every bath or grooming session?",
      answer:
        "Yes. After every bath or grooming session, you'll receive a digital Bath & Groom Care Summary saved directly to your pet's lifelong wellness log. It highlights any subtle changes or potential concerns noticed during the check, along with tailored care recommendations to help you look after your pet better. (Note: This is a routine grooming observation, not a veterinary diagnosis.)",
    },
    {
      question: "What happens if my groomer is running late or doesn't show up?",
      answer:
        "You can check whether your groomer has departed and view their estimated arrival time (ETA) directly on the platform. If the delay is minor, you can choose to proceed with the appointment. If the estimated delay is too long, you may cancel and our team will review a partial or full refund based on the actual situation. If the groomer still hasn't departed by your scheduled appointment time, it counts as a no-show and you will receive a 100% full refund.",
    },
    {
      question: "How do I pay for my appointment?",
      answer:
        "All payments are processed securely through Mutopia, covering the service fee and any applicable travel fee for At-Your-Door visits—always shown clearly before you confirm.",
    },
  ];

  return (
    <div
      id="faq"
      className="bg-gradient-to-b from-[#FFF] to-[rgba(255,231,210,0.40)] w-full pt-[60px] pb-[80px]"
      data-name="FAQ"
    >
      <div className="flex flex-col items-center w-full">
        <div className="flex flex-col gap-[56px] items-center w-full md:px-[28px]">
          {/* FAQ Section */}
          <div className="flex flex-col gap-[20px] md:gap-[56px] items-center px-[28px] md:px-0 w-full max-w-[784px]">
            {/* Title Section */}
            <div className="flex flex-col gap-[16px] items-center text-center w-full">
              <p className="font-comfortaa leading-[40px] text-[#4a3c2a] text-[32px] text-center">
                {tx("Frequently Asked Questions")}
              </p>
              <p className="font-comfortaa font-normal leading-[28px] text-[16px] text-[rgba(74,60,42,0.7)] max-w-[580px] text-center">
                {tx("Everything you need to know about our grooming services, from booking to payment.")}
              </p>
            </div>

            {/* Accordion List */}
            <CustomAccordion items={faqs} />
          </div>
        </div>
      </div>
    </div>
  );
}
