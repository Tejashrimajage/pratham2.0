import { useTranslation } from 'next-i18next';
import SecureLogout from '@shared-lib-v2/lib/SecureLogout/SecureLogout';
import { LogoutResult } from '@shared-lib-v2/utils/API/secureLogout';
import { telemetryFactory } from '@/utils/telemetry';
import ReactGA from 'react-ga4';
import { Telemetry } from '@/utils/app.constant';
import { useQueryClient } from '@tanstack/react-query';
import { preserveLocalStorage } from '@/utils/helper';
const loginUrl = process.env.NEXT_PUBLIC_LOGIN_URL;

function Logout() {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  const onLoggedOut = () => {
    telemetryFactory.interact({
      context: {
        env: 'sign-out',
        cdata: [],
      },
      edata: {
        id: 'logout-success',
        type: Telemetry.CLICK,
        subtype: '',
        pageid: 'sign-out',
      },
    });
    ReactGA.event('logout-success', {
      userId: localStorage.getItem('userId'),
    });
    if (typeof window !== 'undefined' && window.localStorage) {
      // Specify the keys you want to keep
      preserveLocalStorage();
    }
    queryClient.clear();
    //@ts-ignore
    window.parent.location.href = loginUrl;
  };

  const onFailure = (result: LogoutResult) => {
    ReactGA.event('logout-fail', {
      error: result.status === 'failed' ? result.httpStatus ?? 'network' : '',
    });
  };

  return (
    <SecureLogout onLoggedOut={onLoggedOut} onFailure={onFailure} t={t} />
  );
}

export default Logout;
