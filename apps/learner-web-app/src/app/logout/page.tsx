'use client';
import { preserveLocalStorage } from '@learner/utils/helper';
import { useTranslation } from '@shared-lib';
import { Telemetry } from '@shared-lib-v2/DynamicForm/utils/app.constant';
import { telemetryFactory } from '@shared-lib-v2/DynamicForm/utils/telemetry';
import SecureLogout from '@shared-lib-v2/lib/SecureLogout/SecureLogout';

function Logout() {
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
    if (typeof window !== 'undefined' && window.localStorage) {
      preserveLocalStorage();
    }

    // NavaPatham learners belong back on their own landing page, not the
    // generic one. isForNavaPatham survives preserveLocalStorage().
    const isForNavaPatham = localStorage.getItem('isForNavaPatham') === 'true';

    // Full page load: cancels any request still using the old tokens.
    window.location.replace(isForNavaPatham ? '/navapatham' : '/');
  };

  return <SecureLogout onLoggedOut={onLoggedOut} t={t} />;
}

export default Logout;
