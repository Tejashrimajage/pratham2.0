import { serverSideTranslations } from "next-i18next/serverSideTranslations";
import { useTranslation } from "next-i18next";
import { useQueryClient } from '@tanstack/react-query';
import { preserveLocalStorage } from "@/utils/helper";
import SecureLogout from '@shared-lib-v2/lib/SecureLogout/SecureLogout';

function Logout() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const onLoggedOut = () => {
    if (typeof window !== 'undefined' && window.localStorage) {
      // Specify the keys you want to keep
      preserveLocalStorage();
    }
    queryClient.clear();
    // Full page load: cancels any request still using the old tokens.
    window.location.replace("/login");
  };

  return <SecureLogout onLoggedOut={onLoggedOut} t={t} />;
}

export async function getStaticProps({ locale }: any) {
  return {
    props: {
      ...(await serverSideTranslations(locale, ["common"])),
    },
  };
}

export default Logout;
