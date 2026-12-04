import { useTranslation } from 'next-i18next';
import SecureLogout from '@shared-lib-v2/lib/SecureLogout/SecureLogout';
import { LogoutResult } from '@shared-lib-v2/utils/API/secureLogout';
import { telemetryFactory } from '../utils/telemetry';
import ReactGA from 'react-ga4';
import { Telemetry } from '../utils/app.constant';
import { useQueryClient } from '@tanstack/react-query';
// import useStore from '@/store/store';


type LogoutPageProps = {
  onLogoutSuccess: (response: any) => void;
};

const Logout: React.FC<LogoutPageProps> = ({ onLogoutSuccess }) => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  // const setCohorts = useStore((state) => state.setCohorts);

  const clearLocalStorage = () => {
    if (typeof window !== 'undefined' && window.localStorage) {
      // Specify the keys you want to keep
      const keysToKeep = [
        'preferredLanguage',
        'mui-mode',
        'mui-color-scheme-dark',
        'mui-color-scheme-light',
        'hasSeenTutorial',
        // 'deviceID',
      ];
      // Retrieve the values of the keys to keep
      const valuesToKeep: { [key: string]: any } = {};
      keysToKeep.forEach((key: string) => {
        valuesToKeep[key] = localStorage.getItem(key);
      });

      // Clear all local storage
      localStorage.clear();
      queryClient.clear();
      // setCohorts([]);
      // Re-add the keys to keep with their values
      keysToKeep.forEach((key: string) => {
        if (valuesToKeep[key] !== null) {
          // Check if the key exists and has a value
          localStorage.setItem(key, valuesToKeep[key]);
        }
      });
    }
  };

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
    clearLocalStorage();

    if (onLogoutSuccess) {
      onLogoutSuccess('loggedOut');
    }
  };

  const onFailure = (result: LogoutResult) => {
    ReactGA.event('logout-fail', {
      error: result.status === 'failed' ? result.httpStatus ?? 'network' : '',
    });
  };

  return (
    <SecureLogout onLoggedOut={onLoggedOut} onFailure={onFailure} t={t} />
  );
};

export default Logout;
