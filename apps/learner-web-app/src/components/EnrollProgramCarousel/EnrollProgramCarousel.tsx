import { getTenantInfo } from '@learner/utils/API/ProgramService';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import {
  Box,
  Button,
  Card,
  CardActions,
  Container,
  Grid,
  Typography,
  CircularProgress,
} from '@mui/material';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import 'swiper/css';
import 'swiper/css/autoplay';
import 'swiper/css/navigation';
import 'swiper/css/pagination';
import { Navigation, Pagination, Autoplay } from 'swiper/modules';
import { Swiper, SwiperSlide } from 'swiper/react';
import { Swiper as SwiperClass } from 'swiper/types';
import { useTranslation } from '@shared-lib';
import {
  getUserDetails,
  profileComplitionCheck,
} from '@learner/utils/API/userService';
import SimpleModal from '@learner/components/SimpleModal/SimpleModal';
import SignupSuccess from '@learner/components/SignupSuccess /SignupSuccess ';
import { getAcademicYear } from '@learner/utils/API/AcademicYearService';
import { TenantName } from '@learner/utils/app.constant';
import { logEvent } from '@learner/utils/googleAnalytics';
import { ContentSearch } from '@learner/utils/API/contentService';
import { getAssessmentStatus } from '@learner/utils/API/AssesmentService';
import { getCohortList } from '@learner/utils/API/CohortService';
declare global {
  interface Window {
    ReactNativeWebView?: {
      postMessage: (message: string) => void;
    };
  }
}
interface Program {
  ordering: number;
  name: string;
  tenantId: string;
  type: string;
  templateId?: string;
  channelId?: string;
  collectionFramework?: string;
  params?: {
    uiConfig?: {
      showSignup?: boolean;
      showSignIn?: boolean;
      showProgram?: boolean;
      [key: string]: any;
    };
    [key: string]: any;
  } | null;
  programImages: {
    label: string;
    description: string;
    [key: string]: any; // Additional properties for images
  }[];
}

const EnrollProgramCarousel = ({
  userId,
  isExplorePrograms = false,
  programType,
}: {
  userId?: string | null;
  isExplorePrograms?: boolean;
  programType?: string;
} = {}) => {
  const { t } = useTranslation();
  const router = useRouter();
  const [activeSlide, setActiveSlide] = useState<number>(0);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [tenantId, setTenantId] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [signupSuccessModal, setSignupSuccessModal] = useState(false);
  const [loadingProgram, setLoadingProgram] = useState<{
    id: string;
    action: 'enrolling' | 'accessing';
  } | null>(null);
  const [enrolledProgram, setEnrolledProgram] = useState<Program | null>(null);

  // States for registration assessment gate
  const [assessmentPendingModal, setAssessmentPendingModal] = useState(false);
  const [pendingAssessmentIdentifier, setPendingAssessmentIdentifier] = useState<string | null>(null);
  const [pendingAssessmentAction, setPendingAssessmentAction] = useState<'access' | 'enroll'>('access');
  const [pendingProgramTenantId, setPendingProgramTenantId] = useState<string | null>(null);
  const [assessmentUnavailableModal, setAssessmentUnavailableModal] = useState(false);

  /**
   * checkRegistrationTestStatus
   *
   * Call this before allowing access to a program.
   * Returns:
   *   - true  → assessment already done (or not required) — caller can proceed
   *   - false → assessment pending; modal is shown internally — caller should NOT proceed
   *
   * @param uiConfig  The tenantData.params.uiConfig object for the program being accessed
   */
  type RegistrationTestStatus =
    | 'clear'
    | 'assessmentPending'
    | 'assessmentUnavailable';

  /**
   * Runs the gate assuming the tenant context in localStorage already points at the
   * program being gated. Always call it through checkRegistrationTestStatus, which
   * guarantees that.
   */
  const resolveRegistrationTestStatus = async (
    uiConfig: any,
    enrolledProgramName?: string,
    tenantDataDetails?: any
  ): Promise<RegistrationTestStatus> => {
    console.log('uiConfig=====>', uiConfig);
    // Step 1: Check if registration test is enabled for this program
    const isRegistrationTestEnabled =
      uiConfig?.RegisterationTest === true ||
      uiConfig?.RegisterationTest === 'true';
console.log('isRegistrationTestEnabled=====>', isRegistrationTestEnabled);
    if (!isRegistrationTestEnabled) {
      return 'clear'; // No test required — allow access
    }

    const storedUserId = localStorage.getItem('userId');
    console.log('storedUserId=====>', storedUserId);
    if (!storedUserId) return 'clear';

    try {
      

      if (tenantDataDetails?.tenantType !== 'elearning') {
        const academicYearList = await getAcademicYear();
        const allAcademicYearIds = Array.isArray(academicYearList)
          ? academicYearList
              .map((year: { id?: string; isActive?: boolean }) => year?.id)
              .filter(Boolean)
          : [];
        const activeAcademicYear = Array.isArray(academicYearList)
          ? academicYearList.find((year: { id?: string; isActive?: boolean }) => year?.isActive)
          : undefined;

        let userHasActiveBatch = false;
        for (const yearId of allAcademicYearIds) {
          localStorage.setItem('academicYearId', yearId as string);
          const cohortResponse = await getCohortList(storedUserId, true, true);
          const hasBatch = Array.isArray(cohortResponse?.result)
            ? cohortResponse.result.some(
                (cohort: {
                  type?: string;
                  cohortStatus?: string;
                  cohortMemberStatus?: string;
                }) =>
                  cohort?.type === 'BATCH' &&
                  cohort?.cohortStatus === 'active'
              )
            : false;
          if (hasBatch) {
            userHasActiveBatch = true;
            localStorage.setItem('cohortAssignedToAnyAcademicYearId', 'yes');
            break;
          }
         
        }

        if (activeAcademicYear?.id) {
          localStorage.setItem('academicYearId', activeAcademicYear.id);
        }

        if (userHasActiveBatch) {
          return 'clear';
        }
      }
    } catch (error) {
      console.error('checkRegistrationTestStatus: getCohortList/getAcademicYear failed', error);
    }

    // Step 2: Fetch the registration question set identifier
    let questionSetIdentifier: string | undefined;
    const targetProgramName = enrolledProgramName || localStorage.getItem('userProgram');
    const programFilter =
      targetProgramName === 'Second Chance Program'
        ? [targetProgramName, 'Second Chance']
        : targetProgramName
        ? [targetProgramName]
        : [];
    try {
      const preferredLanguage = localStorage.getItem('preferred_language');
      const response = await ContentSearch({
        query: '',
        filters: {
          status: ['Live'],
          primaryCategory: ['Practice Question Set'],
          assessmentType: 'Eligibility Test',
          ...(preferredLanguage ? { contentLanguage: [preferredLanguage] } : {}),
          program: programFilter,
        },
        sort_by: { lastUpdatedOn: 'desc' },
        limit: 1,
        offset: 0,
      });
      questionSetIdentifier = response?.result?.QuestionSet?.[0]?.identifier;
      console.log('questionSetIdentifier=====>', questionSetIdentifier);
    } catch (error) {
      console.error('checkRegistrationTestStatus: ContentSearch failed', error);
    }

    if (!questionSetIdentifier) {
      // No question set available — block access and show unavailable modal
      console.warn('checkRegistrationTestStatus: No question set found');
      setAssessmentUnavailableModal(true);
      return 'assessmentUnavailable';
    }

    // Step 3: Check if this user has already submitted the assessment
    try {
      const result = await getAssessmentStatus({
        userId: storedUserId,
        courseId: questionSetIdentifier,
        unitId: questionSetIdentifier,
        contentId: questionSetIdentifier,
      });
console.log('result=====>', result);
      // Empty array → assessment not yet completed → block access and show modal
      if (Array.isArray(result) && result.length === 0) {
        localStorage.setItem('registerationTestQuestionSetIdentifier', questionSetIdentifier);
        setPendingAssessmentIdentifier(questionSetIdentifier);
        return 'assessmentPending'; // Block access
      }

      // Has data → assessment already completed → allow access
      return 'clear';
    } catch (error) {
      console.error('checkRegistrationTestStatus: getAssessmentStatus failed', error);
      return 'clear'; // On API failure, allow access gracefully
    }
  };

  const checkRegistrationTestStatus = async (
    uiConfig: any,
    enrolledProgramName?: string,
    tenantDataDetails?: any
  ): Promise<RegistrationTestStatus> => {
    // The batch / question-set lookups inside the gate are tenant-scoped: the axios
    // interceptor stamps `tenantid` from localStorage on every request. The Android
    // branch of handleAccessProgram delegates the actual program switch to native, so
    // localStorage still points at whatever program the previous flow left behind (e.g.
    // a program the user just enrolled into) — the active-batch lookup then queries the
    // wrong tenant, finds no batch, and wrongly shows the "test unavailable" popup.
    // Point the tenant context at the program being gated, then put it back.
    const targetTenantId = tenantDataDetails?.tenantId;
    const previousTenantId = localStorage.getItem('tenantId');
    const previousAcademicYearId = localStorage.getItem('academicYearId');
    // Callers that already switched the app into the target program (web path) keep
    // their context; only a temporary override has to be undone.
    const shouldRestoreTenantContext = Boolean(
      targetTenantId && previousTenantId && previousTenantId !== targetTenantId
    );

    if (targetTenantId) {
      localStorage.setItem('tenantId', targetTenantId);
    }

    try {
      return await resolveRegistrationTestStatus(
        uiConfig,
        enrolledProgramName,
        tenantDataDetails
      );
    } finally {
      if (shouldRestoreTenantContext && previousTenantId) {
        localStorage.setItem('tenantId', previousTenantId);
        if (previousAcademicYearId) {
          localStorage.setItem('academicYearId', previousAcademicYearId);
        }
      }
    }
  };

  const handleSlideChange = (swiper: SwiperClass) => {
    setActiveSlide(swiper.realIndex);
  };

  useEffect(() => {
    const fetchTenantInfo = async () => {
      try {
        setIsLoading(true);
        const res = await getTenantInfo();
        // console.log('Tenant Info:', res?.result);
        const programsData = res?.result || [];
        const visiblePrograms = programsData?.filter(
          (program: any) =>
            program?.params?.uiConfig?.showProgram === true &&
            program?.params?.uiConfig?.showSignup === true
          //below code show pragyanpath program in explore programs tab
          // || program?.params?.uiConfig?.sso?.length > 0
        );
        localStorage.setItem('programsDataLogin', JSON.stringify(programsData));
        localStorage.setItem('visibleProgramsLogin', JSON.stringify(visiblePrograms));

        const isVolunteer = programType === 'VolunteerOnboarding';
        const typeFiltered = (list: any[]) =>
          programType
            ? list.filter((p: any) =>
                isVolunteer
                  ? p.type === 'VolunteerOnboarding' || p?.params?.uiConfig?.isVolunteerShow == true
                  : p.type !== 'VolunteerOnboarding' && p?.params?.uiConfig?.isVolunteerShow !== true
              )
            : list;

        if (isExplorePrograms) {
          if (userId) {
            const data = await getUserDetails(userId, true);
            const tenantData = data?.result?.userData?.tenantData || [];
            const enrolledTenantIds = tenantData.map((item: any) => item.tenantId);
            const explorePrograms = typeFiltered(
              visiblePrograms?.filter(
                (program: any) => !enrolledTenantIds.includes(program.tenantId)
              ) || []
            );
            setPrograms(explorePrograms);
          } else {
            setPrograms(typeFiltered(visiblePrograms || []));
          }
        } else if (userId) {
          // For My Programs tab, show only enrolled programs
          const data = await getUserDetails(userId, true);
          const tenantData = data?.result?.userData?.tenantData?.filter((item: any) =>
            item?.roles?.some((role: any) => role?.roleName === 'Learner')
          );
          const filterIds = tenantData.map((item: any) => item.tenantId);
          const filteredPrograms = typeFiltered(
            programsData?.filter((program: any) => filterIds.includes(program.tenantId)) || []
          );
          setPrograms(filteredPrograms);
        } else {
          setPrograms(typeFiltered(visiblePrograms || []));
        }
        const tenantIds = res?.result?.map((item: any) => item.tenantId);
        setTenantId(tenantIds);
      } catch (error) {
        console.error('Failed to fetch tenant info:', error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchTenantInfo();
  }, [userId, isExplorePrograms, programType]);

  const handleProgramSwitch = async (program: Program) => {
    if (!userId) {
      router.push('/login');
      return;
    }

    try {
      const storedUserId = localStorage.getItem('userId');
      const token = localStorage.getItem('token');

      if (!storedUserId || !token) {
        console.error('UserId or token not found in localStorage');
        router.push('/login');
        return;
      }

      // Get user details to find tenant data
      const userResponse = await getUserDetails(storedUserId, true);
      const tenantData = userResponse?.result?.userData?.tenantData?.find(
        (tenant: any) => tenant.tenantId === program.tenantId
      );

      if (!tenantData) {
        console.error('Tenant data not found for this program');
        return;
      }

      // Check if user has Learner role
      const roles = tenantData?.roles || [];
      const hasLearnerRole = roles.some(
        (role: any) => role?.roleName === 'Learner'
      );
      if (!hasLearnerRole && roles.length > 0) {
        console.error('User does not have Learner role for this program');
        return;
      }
     if(localStorage.getItem('isAndroidApp') == 'yes')
      {
        // Get refreshToken with fallback - check refreshTokenForAndroid first, then refreshToken
        let refreshToken = localStorage.getItem('refreshTokenForAndroid');
        // Fallback to refreshToken if refreshTokenForAndroid is null or empty
        if (!refreshToken || refreshToken === '') {
          refreshToken = localStorage.getItem('refreshToken');
        }
        
       // Send message to React Native WebView
       if (window.ReactNativeWebView) {

         window.ReactNativeWebView.postMessage(JSON.stringify({
           type: 'ACCESS_PROGRAM_EVENT', // Event type identifier
           data: {
             userId: userId,
             tenantId: program.tenantId,
             token: localStorage.getItem('token'),
             refreshToken: refreshToken,
           
             // Add any data you want to send
           }
         }));
       }
       
      }
       else{
      // Set all localStorage values for the selected program
      localStorage.setItem('userId', storedUserId);
      localStorage.setItem(
        'templtateId',
        tenantData?.templateId || program?.templateId || ''
      );
      localStorage.setItem(
        'userIdName',
        userResponse?.result?.userData?.username
      );
      localStorage.setItem(
        'firstName',
        userResponse?.result?.userData?.firstName || ''
      );

      const tenantId = tenantData?.tenantId;
      const tenantName = tenantData?.tenantName;
      const uiConfig = tenantData?.params?.uiConfig;
      const landingPage = tenantData?.params?.uiConfig?.landingPage;

      localStorage.setItem('landingPage', landingPage);
      localStorage.setItem('uiConfig', JSON.stringify(uiConfig || {}));
      localStorage.setItem('tenantId', tenantId);
      localStorage.setItem('userProgram', tenantName);

      // Set channel and collection framework
      const channelId = tenantData?.channelId;
      if (channelId) {
        localStorage.setItem('channelId', channelId);
      }

      const collectionFramework = tenantData?.collectionFramework;
      if (collectionFramework) {
        localStorage.setItem('collectionFramework', collectionFramework);
      }

      // Set cookie
      document.cookie = `token=${token}; path=/; secure; SameSite=Strict`;

      // Check profile completion
      await profileComplitionCheck();

      // Handle academic year for YOUTHNET
      if (tenantName === TenantName.YOUTHNET) {
        const academicYearResponse = await getAcademicYear();
        if (academicYearResponse?.[0]?.id) {
          localStorage.setItem('academicYearId', academicYearResponse[0].id);
        }
      }

      // Log analytics event
      logEvent({
        action: 'switch-program-from-card',
        category: 'Programs Page',
        label: 'Program Card Clicked',
      });

      // Navigate to landing page to avoid unauthorized issues
      router.push(landingPage || '/home');
    }
    } catch (error) {
      console.error('Failed to switch program:', error);
    }
  };

  const handleAccessProgram = async (program: Program) => {
    if (!userId) {
      // If no userId, redirect to login
      router.push('/login');
      return;
    }
   
      {
    try {
      setLoadingProgram({ id: program.tenantId, action: 'accessing' });
      const storedUserId = localStorage.getItem('userId');
      const token = localStorage.getItem('token');

      if (!storedUserId || !token) {
        console.error('UserId or token not found in localStorage');
        router.push('/login');
        return;
      }

      // Get user details to find tenant data
      const userResponse = await getUserDetails(storedUserId, true);
      const tenantData = userResponse?.result?.userData?.tenantData?.find(
        (tenant: any) => tenant.tenantId === program.tenantId
      );

      if (!tenantData) {
        console.error('Tenant data not found for this program');
        return;
      }

      // Check if user has Learner role (for MY_PROGRAMS, user should already be enrolled)
      const roles = tenantData?.roles || [];
      console.log('roles=====>', roles);
      const hasLearnerRole = roles.some(
        (role: any) => role?.roleName === 'Learner'
      );
      console.log('hasLearnerRole=====>', hasLearnerRole);
      if (!hasLearnerRole && roles.length > 0) {
        console.error('User does not have Learner role for this program');
        return;
      }
 if(localStorage.getItem('isAndroidApp') == 'yes')
      {
        const assessmentStatus = await checkRegistrationTestStatus(
          tenantData?.params?.uiConfig,
          program?.name,
          tenantData
        );
        if (assessmentStatus === 'assessmentPending') {
          setPendingAssessmentAction('access');
          setPendingProgramTenantId(program.tenantId);
          setAssessmentPendingModal(true);
          return;
        }
        if (assessmentStatus === 'assessmentUnavailable') {
          setPendingProgramTenantId(program.tenantId);
          return;
        } else {
       // Get refreshToken with fallback - check refreshTokenForAndroid first, then refreshToken
       let refreshToken = localStorage.getItem('refreshTokenForAndroid');
       // Fallback to refreshToken if refreshTokenForAndroid is null or empty
       if (!refreshToken || refreshToken === '') {
         refreshToken = localStorage.getItem('refreshToken');
       }
      
       // Send message to React Native WebView
       if (window.ReactNativeWebView) {
         window.ReactNativeWebView.postMessage(JSON.stringify({
           type: 'ACCESS_PROGRAM_EVENT', // Event type identifier
           data: {
             userId: userId,
             tenantId: program.tenantId,
             token: localStorage.getItem('token'),
             refreshToken: refreshToken,
           
             // Add any data you want to send
           }
         }));}
       }
       
      }
      // Set localStorage values similar to callBackSwitchDialog
    else{  localStorage.setItem('userId', storedUserId);
      localStorage.setItem(
        'templtateId',
        tenantData?.templateId || program?.templateId || ''
      );
      localStorage.setItem(
        'userIdName',
        userResponse?.result?.userData?.username
      );
      localStorage.setItem(
        'firstName',
        userResponse?.result?.userData?.firstName || ''
      );

      const tenantId = tenantData?.tenantId;
      const tenantName = tenantData?.tenantName;
      const uiConfig = tenantData?.params?.uiConfig;
      const landingPage = tenantData?.params?.uiConfig?.landingPage;

      localStorage.setItem('landingPage', landingPage);
      localStorage.setItem('uiConfig', JSON.stringify(uiConfig || {}));
      localStorage.setItem('tenantId', tenantId);
      localStorage.setItem('userProgram', tenantName);

      // Check profile completion
      await profileComplitionCheck();

      // Handle academic year for YOUTHNET
      if (tenantName === TenantName.YOUTHNET) {
        const academicYearResponse = await getAcademicYear();
        if (academicYearResponse?.[0]?.id) {
          localStorage.setItem('academicYearId', academicYearResponse[0].id);
        }
      }

      // Set channel and collection framework
      const channelId = tenantData?.channelId;
      localStorage.setItem('channelId', channelId);

      const collectionFramework = tenantData?.collectionFramework;
      localStorage.setItem('collectionFramework', collectionFramework);

      // Set cookie
      document.cookie = `token=${token}; path=/; secure; SameSite=Strict`;
      
      // Log analytics event
      logEvent({
        action: 'access-program-from-my-programs',
        category: 'Programs Page',
        label: 'Access Program Button Clicked',
      });
      console.log('enrolledProgram=====>', enrolledProgram);
      const assessmentStatus = await checkRegistrationTestStatus(
        uiConfig,
        program?.name,
        tenantData
      );
      if (assessmentStatus === 'assessmentPending') {
        localStorage.setItem('registerationTestGiven', "No");
        setPendingAssessmentAction('enroll');
        setPendingProgramTenantId(program.tenantId);
        setAssessmentPendingModal(true);
      }
      // Redirect to landing page
      else if (assessmentStatus === 'assessmentUnavailable') {
        return;
      } else if (enrolledProgram) {
       // localStorage.setItem('registerationTestGiven', "Yes");

        router.push(enrolledProgram?.params?.uiConfig?.landingPage || '/home');
      }
      else{
        localStorage.setItem('registerationTestGiven', "Yes");
      router.push(landingPage || '/home');
    }
    }
    } catch (error) {
      console.error('Failed to access program:', error);
      // You can add error handling/toast notification here
    } finally {
      setLoadingProgram(null);
    }}
  };

  const handleEnroll = async (program: Program) => {
    if (!userId || !isExplorePrograms) {
      // If no userId or not explore programs tab, redirect to registration
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem('userProgram', program?.name);
      }
      router.push('/registration?tenantId=' + program?.tenantId);
      return;
    }

    try {
      setLoadingProgram({ id: program.tenantId, action: 'enrolling' });
      const storedUserId = localStorage.getItem('userId');

      if (!storedUserId) {
        console.error('UserId not found in localStorage');
        return;
      }

      // Store program information for EditProfile page
      if (typeof window !== 'undefined' && window.localStorage) {
        // Store tenantId temporarily for EditProfile to fetch correct form schema
        const currentTenantId = localStorage.getItem('tenantId');
        localStorage.setItem('previousTenantId', currentTenantId || '');
        localStorage.setItem('tenantId', program.tenantId);
        localStorage.setItem('userProgram', program?.name);

        // Store uiConfig if available
        if (program?.params?.uiConfig) {
          localStorage.setItem(
            'uiConfig',
            JSON.stringify(program.params.uiConfig)
          );
        }

        // Store landing page if available
        if (program?.params?.uiConfig?.landingPage) {
          localStorage.setItem(
            'landingPage',
            program.params.uiConfig.landingPage
          );
        }

        // Store enrolled program data for the profile completion page
        localStorage.setItem(
          'enrolledProgramData',
          JSON.stringify({
            tenantId: program.tenantId,
            name: program.name,
            params: program.params,
            templateId: program.templateId,
            channelId: program.channelId,
            collectionFramework: program.collectionFramework,
          })
        );
      }

      //volunteer enboard flow integration
      localStorage.setItem('onboardTenantId', program.tenantId);
      localStorage.setItem('temp_program_type', program?.type);

      // Navigate to enrollment profile completion page
      router.push('/enroll-profile-completion');
    } catch (error) {
      console.error('Failed to enroll in program:', error);
      // You can add error handling/toast notification here
    } finally {
      setLoadingProgram(null);
    }
  };

  const onCloseSignupSuccessModal = () => {
    setSignupSuccessModal(false);
    setEnrolledProgram(null); // Clear enrolled program when modal is closed
  };

  const onSigin = async () => {
    console.log(localStorage.getItem('tenantId'))
    setSignupSuccessModal(false);

    // If there's an enrolled program, sign in to it
    if (enrolledProgram) {
     if(localStorage.getItem('isAndroidApp') == 'yes')
        {
         // Get refreshToken with fallback - check refreshTokenForAndroid first, then refreshToken
         let refreshToken = localStorage.getItem('refreshTokenForAndroid');
         // Fallback to refreshToken if refreshTokenForAndroid is null or empty
         if (!refreshToken || refreshToken === '') {
           refreshToken = localStorage.getItem('refreshToken');
         }
         console.log('onSigin - refreshTokenForAndroid', localStorage.getItem('refreshTokenForAndroid'));
         console.log('onSigin - refreshToken (fallback)', localStorage.getItem('refreshToken'));
         console.log('onSigin - Using refreshToken:', refreshToken);
         // Send message to React Native WebView

              //  const enrolledProgramData = localStorage.getItem('enrolledProgramData');
               
              //        const program = JSON.parse(enrolledProgramData || '{}');


         if (window.ReactNativeWebView) {
           window.ReactNativeWebView.postMessage(JSON.stringify({
             type: 'ENROLL_PROGRAM_EVENT', // Event type identifier
             data: {
               userId: localStorage.getItem('userId'),
               tenantId: enrolledProgram?.tenantId,
               token: localStorage.getItem('token'),
               refreshToken: refreshToken,
             
               // Add any data you want to send
             }
           }));
         }
        }
      else{
 await handleAccessProgram(enrolledProgram);
      setEnrolledProgram(null); // Clear the enrolled program
      }
     
    } else {
      // Fallback to home if no program is stored
      router.push('/home');
    }
  };

  return (
    <Container
      maxWidth="xl"
      sx={{
        px: { xs: 2, sm: 3, md: 2 },
        mx: 'auto',
      }}
    >
      <Box sx={{ my: { xs: 3, sm: 4, md: 3 } }}>
        {/* <Typography
          variant="h5"
          component="h2"
          fontWeight="bold"
          sx={{
            mb: 3,
            fontWeight: 600,
            fontSize: '32px',
            color: '#1F1B13',
            textAlign: 'center',
          }}
        >
          {t('LEARNER_APP.HOME.OUR_PROGRAMS')}
        </Typography> */}

        {isLoading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
            <CircularProgress />
          </Box>
        ) : programs.length === 0 ? (
          <Box sx={{ textAlign: 'center', py: 4 }}>
            <Typography variant="h2" color="textSecondary">
              {t('LEARNER_APP.HOME.NO_PROGRAMS_FOUND') ||
                "No programs found."}
            </Typography>
          </Box>
        ) : !isExplorePrograms && programs.length === 0 ? (
          <Box sx={{ textAlign: 'center', py: 4 }}>
            <Typography variant="h2" color="textSecondary">
              {t('LEARNER_APP.HOME.NO_REGISTERED_PROGRAMS') ||
                "You haven't registered for any program."}
            </Typography>
          </Box>
        ) : (
          <Grid container spacing={{ xs: 2, sm: 2, md: 2 }}>
            {programs?.map((program) => (
              <Grid item xs={12} sm={6} md={4} key={program?.ordering}>
                <SwiperSlide>
                  <Card
                    onClick={() => {
                      // If it's My Programs tab (not explore), make card clickable to switch program
                      if (!isExplorePrograms && userId) {
                        handleProgramSwitch(program);
                      }
                    }}
                    sx={{
                      maxWidth: '100%',
                      height: { xs: 'auto', sm: '400px' },
                      minHeight: { xs: '350px', sm: '400px' },
                      display: 'flex',
                      flexDirection: 'column',
                      borderRadius: 2,
                      overflow: 'hidden',
                      boxShadow: 3,
                      cursor:
                        !isExplorePrograms && userId ? 'pointer' : 'default',
                      transition: 'transform 0.2s, box-shadow 0.2s',
                      '&:hover':
                        !isExplorePrograms && userId
                          ? {
                              transform: 'translateY(-4px)',
                              boxShadow: 6,
                            }
                          : {},
                    }}
                  >
                    <Box
                      sx={{
                        p: { xs: 1.5, sm: 2 },
                        backgroundColor: '#FFDEA1',
                        textAlign: 'center',
                      }}
                    >
                      <Typography
                        variant="h6"
                        sx={{
                          fontWeight: 500,
                          fontSize: { xs: '16px', sm: '18px' },
                          color: '#1F1B13',
                        }}
                        component="div"
                        fontWeight="bold"
                      >
                        {program?.name}
                      </Typography>
                    </Box>

                    <Box
                      sx={{
                        flexGrow: 1,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'flex-start',
                        minHeight: 0,
                      }}
                    >
                      <Box sx={{ position: 'relative' }}>
                        <Swiper
                          modules={[Navigation, Pagination, Autoplay]}
                          spaceBetween={0}
                          slidesPerView={1}
                          navigation={{
                            nextEl: `.next-${program?.ordering}`,
                            prevEl: `.prev-${program?.ordering}`,
                          }}
                          pagination={{
                            clickable: true,
                            el: `.pagination-${program?.ordering}`,
                            bulletActiveClass:
                              'swiper-pagination-bullet-active',
                            bulletClass: 'swiper-pagination-bullet',
                          }}
                          loop={true}
                          autoplay={{
                            delay: 3000,
                            disableOnInteraction: false,
                          }}
                        >
                          {(program?.programImages?.length > 0
                            ? program.programImages
                            : [null]
                          ).map((slide: any, slideIndex) => {
                            return (
                              <SwiperSlide
                                key={`slide-${program.ordering}-${slideIndex}`}
                              >
                                <Box
                                  sx={{
                                    margin: { xs: '8px', sm: '10px' },
                                    height: { xs: '180px', sm: '200px' },
                                    display: 'flex',
                                    justifyContent: 'center',
                                  }}
                                >
                                  <img
                                    src={slide || '/images/default.png'} // Use dummy image if slide is null
                                    alt="img"
                                    style={{
                                      borderRadius: '24px',
                                      width: 'unset',
                                      height: '100%',
                                      objectFit: 'cover',
                                    }}
                                    onError={(e) => {
                                      (e.target as HTMLImageElement).src =
                                        '/images/default.png';
                                    }}
                                  />
                                </Box>
                              </SwiperSlide>
                            );
                          })}
                        </Swiper>
                        {program?.programImages?.length > 0 && (
                          <Box sx={{ my: 2 }}>
                            <Box
                              display="flex"
                              justifyContent="center"
                              alignItems="center"
                              gap={2}
                            >
                              {/* Left Arrow Button */}
                              {program?.programImages?.length > 1 && (
                                <Button
                                  className={`prev-${program.ordering}`}
                                  sx={{
                                    minWidth: '30px',
                                    width: '30px',
                                    height: '30px',
                                    p: 0,
                                    borderRadius: '50%',
                                    backgroundColor: '#FFFFFF',
                                    boxShadow: '0px 1px 2px 0px #0000004D',
                                    color: 'gray',
                                    '&:hover': {
                                      backgroundColor: '#e0e0e0',
                                    },
                                  }}
                                >
                                  <ChevronLeftIcon
                                    sx={{
                                      color: '#1F1B13',
                                      fontSize: '30px',
                                    }}
                                  />
                                </Button>
                              )}

                              {/* Pagination Dots */}
                              <Box
                                className={`pagination-${program?.ordering}`}
                                sx={{
                                  display: 'flex',
                                  '& .swiper-pagination-bullet': {
                                    width: '30px',
                                    height: '4px',
                                    borderRadius: '2px',
                                    backgroundColor: '#CDC5BD',
                                    opacity: 1,
                                    mx: 0.5,
                                  },
                                  '& .swiper-pagination-bullet-active': {
                                    backgroundColor: '#FDB813',
                                  },
                                }}
                              ></Box>

                              {/* Right Arrow Button */}
                              {program?.programImages?.length > 1 && (
                                <Button
                                  className={`next-${program?.ordering}`}
                                  sx={{
                                    minWidth: '30px',
                                    width: '30px',
                                    height: '30px',
                                    p: 0,
                                    borderRadius: '50%',
                                    backgroundColor: '#FFFFFF',
                                    boxShadow: '0px 1px 2px 0px #0000004D',
                                    color: 'gray',
                                    '&:hover': {
                                      backgroundColor: '#e0e0e0',
                                    },
                                  }}
                                >
                                  <ChevronRightIcon
                                    sx={{
                                      color: '#1F1B13',
                                      fontSize: '30px',
                                    }}
                                    fontSize="small"
                                  />
                                </Button>
                              )}
                            </Box>
                          </Box>
                        )}
                      </Box>
                    </Box>

                    <CardActions
                      sx={{
                        p: { xs: 1.5, sm: 2 },
                        pt: { xs: 1, sm: 2 },
                        mt: 'auto',
                        pb: { xs: 1.5, sm: 2 },
                      }}
                    >
                      {program?.params?.uiConfig?.showSignup === true && (
                        <Button
                          fullWidth
                          variant="contained"
                          color="primary"
                          disabled={loadingProgram?.id === program.tenantId}
                          sx={{
                            borderRadius: 50,
                            backgroundColor: '#FDBE16',
                            fontSize: { xs: '14px', sm: '16px' },
                            py: { xs: 1, sm: 1.5 },
                            '&:hover': {
                              backgroundColor: '#FDBE16',
                            },
                          }}
                          onClick={(e) => {
                            // Prevent card click when button is clicked
                            e.stopPropagation();
                            // If userId exists and it's not explore programs tab, call handleAccessProgram
                            if (userId && !isExplorePrograms) {
                              handleAccessProgram(program);
                            } else {
                              handleEnroll(program);
                            }
                          }}
                        >
                          {loadingProgram?.id === program.tenantId
                            ? loadingProgram.action === 'accessing'
                              ? t('LEARNER_APP.HOME.ACCESSING_PROGRAM') ||
                                'Accessing Program...'
                              : t('LEARNER_APP.HOME.ENROLLING') ||
                                'Enrolling...'
                            : userId && isExplorePrograms
                            ? t('LEARNER_APP.HOME.ENROLL')
                            : userId
                            ? t('LEARNER_APP.HOME.ACCESS_PROGRAM')
                            : t('LEARNER_APP.HOME.ENROLL')}
                        </Button>
                      )}
                    </CardActions>
                  </Card>
                </SwiperSlide>
              </Grid>
            ))}
          </Grid>
        )}
      </Box>

      <SimpleModal
        open={signupSuccessModal}
        onClose={onCloseSignupSuccessModal}
        showFooter={true}
        primaryText={t('LEARNER_APP.REGISTRATION_FLOW.START_LEARNING')}
        primaryActionHandler={onSigin}
      >
        <Box p="10px">
          <SignupSuccess />
        </Box>
      </SimpleModal>

      {/* Assessment Gate Modal — shown when registration test is pending */}
      <SimpleModal
        open={assessmentPendingModal}
        onClose={() => setAssessmentPendingModal(false)}
        showFooter={true}
        primaryText={t('LEARNER_APP.REGISTRATION_FLOW.START_ASSESSMENT')}
        primaryActionHandler={() => {
          setAssessmentPendingModal(false);
          // Mark the registration test as addressed (parity with Close) so the
          // ClientLayout route guard doesn't lock the user out of programs if they
          // start the test and then abort it.
          localStorage.setItem('registerationTestGiven', 'Yes');
          if (pendingAssessmentIdentifier) {
            setTimeout(() => {
              globalThis.location.href = `/player/${pendingAssessmentIdentifier}?previousPage=${encodeURIComponent('/scp-dashboard')}&exitLink=${encodeURIComponent('/reattempt-check')}`;
            }, 100);
          }
        }}
        secondaryText={t('COMMON.CLOSE')}
        secondaryActionHandler={() => {
          setAssessmentPendingModal(false);
           const isAndroid = localStorage.getItem('isAndroidApp') === 'yes';
      console.log('isAndroid check:', isAndroid);
                localStorage.setItem('registerationTestGiven', 'Yes');

      if(isAndroid)
        {
         console.log('Android path - sending message to WebView');
         // Send message to React Native WebView

              //  const enrolledProgramData = localStorage.getItem('enrolledProgramData');

              //        const program = JSON.parse(enrolledProgramData || '{}');


            // Get refreshToken with fallback - check refreshTokenForAndroid first, then refreshToken
          let refreshToken = localStorage.getItem('refreshTokenForAndroid');
          // Fallback to refreshToken if refreshTokenForAndroid is null or empty
          if (!refreshToken || refreshToken === '') {
            refreshToken = localStorage.getItem('refreshToken');
          }
          if (window.ReactNativeWebView) {
            window.ReactNativeWebView.postMessage(JSON.stringify({
              type: pendingAssessmentAction === 'access' ? 'ACCESS_PROGRAM_EVENT' : 'ENROLL_PROGRAM_EVENT',
              data: {
                userId: localStorage.getItem('userId'),
                tenantId: pendingProgramTenantId || localStorage.getItem('tenantId'),
                token: localStorage.getItem('token'),
                refreshToken: refreshToken,
              }
            }));
          }
        }
        else
        {
          const landingPage = localStorage.getItem('landingPage') || '/home';
          globalThis.location.href = landingPage;
        }}}
      >
        <Box p="10px">
          <Typography variant="body1" textAlign="center">
            {t(
              'LEARNER_APP.REGISTRATION_FLOW.ASSESSMENT_BEFORE_ACCESS_MESSAGE'
            )}
          </Typography>
        </Box>
      </SimpleModal>

      <SimpleModal
        open={assessmentUnavailableModal}
        onClose={() => {
          setAssessmentUnavailableModal(false);
          const isAndroid = localStorage.getItem('isAndroidApp') === 'yes';
          if (isAndroid && window.ReactNativeWebView) {
            let refreshToken = localStorage.getItem('refreshTokenForAndroid');
            if (!refreshToken || refreshToken === '') {
              refreshToken = localStorage.getItem('refreshToken');
            }
            window.ReactNativeWebView.postMessage(JSON.stringify({
              type: 'ENROLL_PROGRAM_EVENT',
              data: {
                userId: localStorage.getItem('userId'),
                tenantId: pendingProgramTenantId || localStorage.getItem('tenantId'),
                token: localStorage.getItem('token'),
                refreshToken: refreshToken,
              }
            }));
            return;
          }
          router.push('/scp-dashboard');
        }}
        showFooter={true}
        primaryText={t('LEARNER_APP.REGISTRATION_FLOW.BACK_TO_DASHBOARD')}
        primaryActionHandler={() => {
          setAssessmentUnavailableModal(false);
          const isAndroid = localStorage.getItem('isAndroidApp') === 'yes';
          if (isAndroid && window.ReactNativeWebView) {
            let refreshToken = localStorage.getItem('refreshTokenForAndroid');
            if (!refreshToken || refreshToken === '') {
              refreshToken = localStorage.getItem('refreshToken');
            }
            window.ReactNativeWebView.postMessage(JSON.stringify({
              type: 'ENROLL_PROGRAM_EVENT',
              data: {
                userId: localStorage.getItem('userId'),
                tenantId: pendingProgramTenantId || localStorage.getItem('tenantId'),
                token: localStorage.getItem('token'),
                refreshToken: refreshToken,
              }
            }));
            return;
          }
          router.push('/scp-dashboard');
        }}
      >
        <Box p="10px">
          <Typography variant="body1" textAlign="center">
            {t(
              'LEARNER_APP.REGISTRATION_FLOW.ASSESSMENT_BEFORE_ACCESS_UNAVAILABLE_MESSAGE'
            )}
          </Typography>
        </Box>
      </SimpleModal>
    </Container>
  );
};

export default EnrollProgramCarousel;
