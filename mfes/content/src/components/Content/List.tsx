  'use client';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useRef,
} from 'react';
import FilterAltOutlinedIcon from '@mui/icons-material/FilterAltOutlined';
import SearchIcon from '@mui/icons-material/Search';
import { Box, Button, useTheme, useMediaQuery } from '@mui/material';
import {
  calculateTrackDataItem,
  CommonSearch,
  ContentItem,
  getData,
  getContentCardHref,
} from '@shared-lib';
import { useRouter, useSearchParams } from 'next/navigation';
import BackToTop from '@content-mfes/components/BackToTop';
import RenderTabContent from '@content-mfes/components/ContentTabs';
import HelpDesk from '@content-mfes/components/HelpDesk';
import {
  ContentSearch,
  ContentSearchResponse as ImportedContentSearchResponse,
} from '@content-mfes/services/Search';
import FilterDialog from '@content-mfes/components/FilterDialog';
import { trackingData } from '@content-mfes/services/TrackingService';
import LayoutPage from '@content-mfes/components/LayoutPage';
import { getUserCertificates } from '@content-mfes/services/Certificate';
import { getUserId } from '@shared-lib-v2/utils/AuthService';
import { telemetryFactory } from '@shared-lib-v2/DynamicForm/utils/telemetry';
import { TenantName } from '@shared-lib-v2/utils/app.constant';

// Constants
const SUPPORTED_MIME_TYPES = [
  'application/vnd.ekstep.ecml-archive',
  'application/vnd.ekstep.html-archive',
  'application/vnd.ekstep.h5p-archive',
  'application/pdf',
  'video/mp4',
  'video/webm',
  'application/epub',
  'video/x-youtube',
  'application/vnd.sunbird.questionset',
  'audio/mp3',
  'audio/wav',
  'audio/mpeg',
];

const DEFAULT_TABS = [
  { label: 'Courses', type: 'Course' },
  { label: 'Content', type: 'Learning Resource' },
  { label: 'For Children', type: 'for children' },
  { label: 'Self', type: 'self' },
];

// Custom hook to get current breakpoint
const useCurrentBreakpoint = (theme: any) => {
  const isXs = useMediaQuery(theme.breakpoints.only('xs'));
  const isSm = useMediaQuery(theme.breakpoints.only('sm'));
  const isMd = useMediaQuery(theme.breakpoints.only('md'));
  const isLg = useMediaQuery(theme.breakpoints.only('lg'));
  const isXl = useMediaQuery(theme.breakpoints.up('xl'));

  if (isXl) return 'xl';
  if (isLg) return 'lg';
  if (isMd) return 'md';
  if (isSm) return 'sm';
  return 'xs';
};

// Calculate minimum limit for 2 rows based on specific breakpoint
const calculateLimitForBreakpoint = (breakpoint: string, gridConfig?: any) => {
  const defaultBreakpoints = {
    xs: 6, // 2 items per row -> 4 items for 2 rows
    sm: 6, // 2 items per row -> 4 items for 2 rows
    md: 4, // 3 items per row -> 6 items for 2 rows
    lg: 3, // 4 items per row -> 8 items for 2 rows
    xl: 2.4, // 5 items per row -> 10 items for 2 rows
  };

  const actualBreakpoints = {
    xs: gridConfig?.xs ?? defaultBreakpoints.xs,
    sm: gridConfig?.sm ?? defaultBreakpoints.sm,
    md: gridConfig?.md ?? defaultBreakpoints.md,
    lg: gridConfig?.lg ?? defaultBreakpoints.lg,
    xl: gridConfig?.xl ?? defaultBreakpoints.xl,
  };

  const currentGridValue =
    actualBreakpoints[breakpoint as keyof typeof actualBreakpoints];
  const itemsPerRow = Math.floor(12 / currentGridValue);
  const limitForTwoRows = itemsPerRow * 2;
  return limitForTwoRows;
};

const LIMIT = calculateLimitForBreakpoint('xl'); // Will be 10 for xl breakpoint
const DEFAULT_FILTERS = {
  limit: LIMIT,
  offset: 0,
};

interface TrackDataItem {
  courseId: string;
  enrolled: boolean;
  [key: string]: any;
}

export interface ContentProps {
  _config?: any;
  filters?: object;
  contentTabs?: string[];
  pageName?: string;
  bodyElementObj?: {
    bodyId?: string;
    topPadding?: number;
  };
  handleCardClick?: (
    content: ContentItem,
    e?: any,
    rowNumber?: number
  ) => void | undefined;
  showFilter?: boolean;
  showSearch?: boolean;
  showBackToTop?: boolean;
  showHelpDesk?: boolean;
  isShowLayout?: boolean;
  hasMoreData?: boolean;
  onTotalCountChange?: (count: number) => void;
  telemetryFunctionCalls?: any;
  totalResources?:number;
  setTotalResources?: (count:number) => void;
}

export default function Content(props: Readonly<ContentProps>) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const theme = useTheme();
  const currentBreakpoint = useCurrentBreakpoint(theme);
  const [searchValue, setSearchValue] = useState('');
  const [tabValue, setTabValue] = useState<number>(0);
  const [tabs, setTabs] = useState<typeof DEFAULT_TABS>([]);
  const tab = searchParams.get('tab');

  const [contentData, setContentData] = useState<
    ImportedContentSearchResponse[]
  >([]);
  const [isPageLoading, setIsPageLoading] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [hasMoreData, setHasMoreData] = useState(false);
  const [localFilters, setLocalFilters] = useState<
    typeof DEFAULT_FILTERS & {
      type?: string;
      query?: string;
      filters?: object;
      identifier?: string;
    }
  >(DEFAULT_FILTERS);
  const [trackData, setTrackData] = useState<TrackDataItem[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [filterShow, setFilterShow] = useState(false);
  const [propData, setPropData] = useState<ContentProps>();
  const [currentLimit, setCurrentLimit] = useState<number>(LIMIT);
  const abortControllerRef = useRef<AbortController | null>(null);
 
  // Session keys
  const sessionKeys = {
    filters: `${props?.pageName}_savedFilters`,
    search: `${props?.pageName}_searchValue`,
    scrollId: `${props?.pageName}_scrollToContentId`,
  };

  // Save filters to session
  const persistFilters = useCallback(
    (f: any) => sessionStorage.setItem(sessionKeys.filters, JSON.stringify(f)),
    [sessionKeys.filters]
  );

  const handleSetFilters = useCallback(
    (updater: any) => {
      const updated =
        typeof updater === 'function'
          ? updater(localFilters)
          : { ...localFilters, ...updater };
      setLocalFilters({ ...updated, loadOld: false });
    },
    [localFilters]
  );

  // Responsive limit calculation - recalculate when screen size changes
  useEffect(() => {
    const calculateResponsiveLimit = () => {
      if (propData?._config) {
        const newLimit = calculateLimitForBreakpoint(
          currentBreakpoint,
          propData._config._grid
        );
        if (newLimit !== currentLimit) {
          console.log(
            `Limit changed from ${currentLimit} to ${newLimit} due to screen size change`
          );
          setCurrentLimit(newLimit);
          // Reset offset when limit changes, but respect explicit limit if provided
          setLocalFilters((prev) => ({
            ...prev,
            limit: (propData?.filters as any)?.limit || newLimit,
            offset: 0,
          }));
        }
      }
    };

    // Calculate on mount and when propData changes
    calculateResponsiveLimit();

    // Listen for window resize to recalculate
    const handleResize = () => {
      calculateResponsiveLimit();
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [propData, currentBreakpoint, currentLimit]);

  // Restore saved state
  useEffect(() => {
    const init = async () => {
      const savedFilters = JSON.parse(
        sessionStorage.getItem(sessionKeys.filters) || 'null'
      );
      const savedSearch = sessionStorage.getItem(sessionKeys.search) || '';

      // Get tab value from URL parameter
      const urlTab = searchParams.get('tab');
      const savedTab = urlTab ? parseInt(urlTab) : 0;

      const config = props ?? (await getData('mfes_content_pages_content'));
      setPropData(config);
      setSearchValue(savedSearch);

      // Calculate dynamic limit based on current device breakpoint
      const dynamicLimit = calculateLimitForBreakpoint(
        currentBreakpoint,
        config?._config?._grid
      );
      setCurrentLimit(dynamicLimit);

      const filteredTabs = config?.contentTabs?.length
    ? config.contentTabs
        .map((tabLabel: string) =>
          DEFAULT_TABS.find((tab) => tab.label.toLowerCase() === tabLabel)
        )
        .filter((tab): tab is { label: string; type: string } => Boolean(tab))
    : DEFAULT_TABS;
      
    
      // Use filtered tabs for initial type setting
      const safeTabIndex = Math.min(savedTab, filteredTabs.length - 1);
      const initialType = filteredTabs[safeTabIndex]?.type || 'Course';

      if (savedFilters) {
        setLocalFilters({
          ...(config?.filters ?? {}),
          type: initialType,
          ...savedFilters,
          loadOld: true,
        });
      } else {
        setLocalFilters((prev) => ({
          ...prev,
          ...(config?.filters ?? {}),
          type: initialType,
          limit: (config?.filters as any)?.limit || dynamicLimit, // Use explicit limit if provided, otherwise dynamic limit
          offset: 0, // Start with offset 0
          loadOld: false,
        }));
      }
      console.log("filteredTabs===>",filteredTabs)
     
      setTabs(filteredTabs);
      setTabValue(savedTab);
      setIsPageLoading(false);
    };
    init();
  }, [
    props,
    sessionKeys.filters,
    sessionKeys.search,
    searchParams,
    currentBreakpoint,
  ]);
  // Fetch content with loop to load full data up to offset
  const fetchAllContent = useCallback(
    async (filter: any) => {

      const content: any[] = [];
      const QuestionSet: any[] = [];
      let count = 0;

      if (!filter.type) {
        return { content, QuestionSet, count };
      }

      if (abortControllerRef.current) abortControllerRef.current.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      // Calculate adjusted limit if loadOld is true
      const adjustedLimit = filter.loadOld
        ? filter.offset + filter.limit
        : filter.limit;
      const adjustedOffset = filter.loadOld ? 0 : filter.offset;
      let resultResponse;
      // if((props.filters as any)?.filters?.program===TenantName.CREATIVITY_CLUB){
      //   if (!filter.filters) {
      //     filter.filters = {};
      //   }
      //   (filter.filters as any).primaryCategory = ['Course'];
      // }
      if(props.onTotalCountChange)
      {
        const isCourseType = ['course', 'self'].includes(filter.type?.toLowerCase() || '');
        if (isCourseType) {
          resultResponse = await ContentSearch({
            ...filter,
            offset: adjustedOffset,
            limit: adjustedLimit,
            signal: controller.signal,
            primaryCategory: ['Course'],
          });
          const resultResponse2 = await ContentSearch({
            ...filter,
            offset: adjustedOffset,
            limit: adjustedLimit,
            signal: controller.signal,
            isPrimaryCategory: true,
            primaryCategory: [
              'Learning Resource','Practice Question Set','Activity','Story','Interactive'],
          });
          setTotalCount(resultResponse2?.result?.count);
        } else {
          resultResponse = await ContentSearch({
            ...filter,
            offset: adjustedOffset,
            limit: adjustedLimit,
            signal: controller.signal,
            isPrimaryCategory: true,
            primaryCategory: [
              'Learning Resource','Practice Question Set','Activity','Story','Interactive'],
          });
          setTotalCount(resultResponse?.result?.count);
        }
      }
      else{
        const program = searchParams.get('program');
        const search = searchParams.get('q');

        if(program || (search && (tab === '0' || tab === null)))
        {
          resultResponse = await ContentSearch({
            ...filter,
            offset: adjustedOffset,
            limit: adjustedLimit,
            signal: controller.signal,
            isPrimaryCategory: true,
            primaryCategory: [
              'Learning Resource','Practice Question Set','Activity','Story' ,'Interactive']
          });
        }
        else{
          resultResponse = await ContentSearch({
            ...filter,
            offset: adjustedOffset,
            limit: adjustedLimit,
            signal: controller.signal,
          });
        }
      }
        if(props.setTotalResources && resultResponse?.result?.count)
        {
          props.setTotalResources(resultResponse?.result?.count);
        }
     
      
console.log('API response for content search:', resultResponse);
      const response = resultResponse?.result;
      if (props?._config?.getContentData) {
        props._config.getContentData(response);
      }
      content.push(...(response?.content || []));
      QuestionSet.push(...(response?.QuestionSet || []));
      count = response?.count || 0;

      return {
        content,
        QuestionSet,
        count,
      };
    },
    [props?._config,tab]
  );

  // Memoized track data fetching
  const fetchDataTrack = useCallback(
    async (
      resultData: ImportedContentSearchResponse[]
    ): Promise<TrackDataItem[]> => {
      console.log('resultData=====>>>>>>', resultData);
      if (!resultData.length) return [];

      try {
        const courseList = resultData
          .map((item) => item.identifier)
          .filter((id): id is string => id !== undefined);
        const userId = getUserId(props?._config?.userIdLocalstorageName);

        if (!userId || !courseList.length) return [];
        const userIdArray = userId.split(',').filter(Boolean);
        
        // Fetch certificates first (don't wait for trackingData as it's delayed)
        const certificates = await getUserCertificates({
          userId: userId,
          courseId: courseList,
          limit: localFilters.limit,
          offset: localFilters.offset,
        });

        // Fetch tracking data asynchronously without blocking
        const trackingPromise = trackingData(userIdArray, courseList);
        if (trackingPromise) {
          trackingPromise.then((courseTrackData) => {
            if (!courseTrackData?.data) return;

            const userTrackData =
              courseTrackData.data.find((course: any) => course.userId === userId)
                ?.course ?? [];

            const updatedTrackData = userTrackData.map((item: any) => {
              const certificate = certificates?.result?.data?.find(
                (cert: any) => cert.courseId === item.courseId
              );
              const certificateStatus = certificate?.status;
              
              const trackDataItem = calculateTrackDataItem(
                item,
                resultData.find(
                  (subItem) => item.courseId === subItem.identifier
                ) ?? {}
              );
              
              // Normalize and map certificate status
            //  let finalStatus = trackDataItem.status; // Default to progress-based status
              
              // if (certificateStatus) {
              //   // Map certificate status values to standardized status
              //   if (certificateStatus === 'viewCertificate') {
              //     finalStatus = 'completed';
              //   } else if (certificateStatus === 'inprogress' || certificateStatus === 'in-progress') {
              //     finalStatus = 'in progress';
              //   } else if (certificateStatus === 'completed') {
              //     finalStatus = 'completed';
              //   } else if (certificateStatus === 'enrolled') {
              //     // If only enrolled but no progress, check if there's progress data
              //     finalStatus = trackDataItem.status || 'not started';
              //   } else {
              //     // For any other certificate status, use it as-is
              //     finalStatus = certificateStatus;
              //   }
              // }
              
              return {
                ...item,
                ...trackDataItem,
               // status: finalStatus,
                enrolled: certificateStatus === 'enrolled',
              };
            });

            // Update track data state when tracking data arrives
            setTrackData((prev) => {
              // If offset is 0, replace all data, otherwise append
              if (localFilters.offset === 0) {
                return updatedTrackData;
              } else {
                // For load more, merge with existing data
                const existingIds = new Set(prev.map((p: any) => p.courseId));
                const newItems = updatedTrackData.filter(
                  (item: any) => !existingIds.has(item.courseId)
                );
                return [...prev, ...newItems];
              }
            });
          })
          .catch((error) => {
            console.error('Error fetching track data:', error);
          });
        }

        // Return empty array initially - tracking data will be updated asynchronously
        return [];
      } catch (error) {
        console.error('Error fetching track data:', error);
        return [];
      }
    },
    [
      localFilters.limit,
      localFilters.offset,
      props?._config?.userIdLocalstorageName,
    ]
  );

  // Load content when filters change
  useEffect(() => {
    let isMounted = true;
    const fetchData = async () => {
      if (
        !localFilters.type ||
        !localFilters.limit ||
        localFilters.offset === undefined
      )
        return;

     setIsLoading(true);
      try {
        const response = await fetchAllContent(localFilters);
        console.log('Content response:', response);
        if (!response || !isMounted) return;
        const newContentData = [
          ...(response.content ?? []),
          ...(response?.QuestionSet ?? []),
        ];
        
        // Trigger async tracking data fetch (doesn't block UI)
        fetchDataTrack(newContentData);
        
        if (!isMounted) return;
        if (localFilters.offset === 0) {
          setContentData(newContentData);
          setTrackData([]); // Reset trackData, will be updated asynchronously
        } else {
          setContentData((prev) => [...(prev ?? []), ...newContentData]);
          // trackData will be updated asynchronously by fetchDataTrack
        }

        setHasMoreData(
          propData?.hasMoreData === false
            ? false
            : response.count > localFilters.offset + newContentData.length
        );
        setIsLoading(false);
      } catch (error) {
        console.error('Error fetching data:', error);
        // Set empty arrays on error to maintain array type
        if (localFilters.offset === 0) {
          setContentData([]);
          setTrackData([]);
        }
      }
    };
    fetchData();

    return () => {
      isMounted = false;
      abortControllerRef.current?.abort();
    };
  }, [
    localFilters,
    fetchAllContent,
    fetchDataTrack,
    propData?.hasMoreData,
    propData?.filters,
  ]);

  // Scroll to saved card ID
  useEffect(() => {
    if (contentData?.length > 0) {
      scrollToSavedContent(sessionKeys, props?.bodyElementObj);
    }
  }, [contentData, sessionKeys, props?.bodyElementObj]);

  // Event handlers
  const handleLoadMore = useCallback(
    (event: React.MouseEvent) => {
      event.preventDefault();
      handleSetFilters({
        ...localFilters,
        offset: localFilters.offset + localFilters.limit,
      });
    },
    [handleSetFilters, localFilters]
  );

  // UI Handlers
  const handleSearchClick = useCallback(() => {
    sessionStorage.setItem(sessionKeys.search, searchValue);
    handleSetFilters((prev: any) => ({
      ...prev,
      query: searchValue.trim(),
      offset: 0,
    }));
  }, [searchValue, sessionKeys.search, handleSetFilters]);

  const handleSearchChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      setSearchValue(event.target.value);
    },
    []
  );

  const handleTabChange = (event: any, newValue: number) => {
    setTabValue(newValue);

    // Update URL with new tab parameter
    const url = new URL(window.location.href);
    url.searchParams.set('tab', newValue.toString());
    router.replace(url.pathname + url.search);

    handleSetFilters({
      offset: 0,
      type: tabs[newValue].type,
    });
  };

  const handleCardClickLocal = useCallback(
    async (content: ContentItem, e?: any, rowNumber?: number) => {
      console.log('Card clicked--------:', content);
      if (typeof window !== 'undefined') {
        const windowUrl = window.location.href;
        // const cleanedUrl = windowUrl.replace(/^\//, '');
        // const env = cleanedUrl.split('/')[0];
        const telemetryInteract = {
          context: {
            env: windowUrl.split('/')[0],
            cdata: [],
          },
          edata: {
            id: 'clicked on ' + content?.contentType + ':' + content?.name,
            type: 'CLICK',
            subtype: '',
            pageid: windowUrl,
            program: localStorage.getItem('userProgram') || '',
            doId: content?.identifier,
          },
        };
        telemetryFactory.interact(telemetryInteract);
      }

      try {
        sessionStorage.setItem(
          sessionKeys.scrollId,
          JSON.stringify({
            id: `${props?.pageName}-${content?.identifier}`,
            rowNumber,
          })
        );
        persistFilters(localFilters);
        
        const activeLink = window.location.pathname + window.location.search;
        
        if (propData?.handleCardClick) {
          propData.handleCardClick(content, e, rowNumber);
        } else if (propData?._config?.enableCardHref !== false) {
          const href = getContentCardHref(
            content,
            props?._config?.contentBaseUrl ?? '',
            activeLink
          );
          if (href) {
            router.push(href);
          }
        } else if (SUPPORTED_MIME_TYPES.includes(content?.mimeType)) {
          router.push(
            `${props?._config?.contentBaseUrl ?? ''}/player/${content?.identifier
            }?activeLink=${encodeURIComponent(activeLink)}`
          );
        } else {
          router.push(
            `${props?._config?.contentBaseUrl ?? ''}/content-details/${content?.identifier
            }?activeLink=${encodeURIComponent(activeLink)}`
          );
        }
      } catch (error) {
        console.error('Failed to handle card click:', error);
      }
    },
    [
      propData?.handleCardClick,
      props?._config?.contentBaseUrl,
      sessionKeys.scrollId,
      router,
      localFilters,
      persistFilters,
    ]
  );

  const handleApplyFilters = useCallback((selectedValues: any) => {
    setFilterShow(false);
    handleSetFilters((prev: any) => ({
      ...prev,
      offset: 0,
      filters:
        Object.keys(selectedValues).length === 0
          ? {}
          : { ...prev.filters, ...selectedValues },
    }));
  }, []);

  // Memoized JSX
  const searchAndFilterSection = useMemo(
    () =>
      (propData?.showSearch ?? propData?.showFilter) && (
        <Box
          sx={{
            width: '100%',
            display: 'flex',
            justifyContent: 'space-between',
            overflow: 'unset !important',
          }}
        >
          {propData?.showSearch && (
            <CommonSearch
              placeholder="Search content.."
              rightIcon={<SearchIcon />}
              onRightIconClick={handleSearchClick}
              inputValue={searchValue}
              onInputChange={handleSearchChange}
              onKeyPress={(ev: any) =>
                ev.key === 'Enter' && handleSearchClick()
              }
              sx={{
                backgroundColor: '#f0f0f0',
                padding: '4px',
                borderRadius: '50px',
                width: '100%',
                marginLeft: '10px',
              }}
            />
          )}
          {propData?.showFilter && (
            <Box>
              <Button variant="outlined" onClick={() => setFilterShow(true)}>
                <FilterAltOutlinedIcon />
              </Button>
              <FilterDialog
                open={filterShow}
                onClose={() => setFilterShow(false)}
                filterValues={localFilters}
                onApply={handleApplyFilters}
              />
            </Box>
          )}
        </Box>
      ),
    [
      propData?.showSearch,
      propData?.showFilter,
      searchValue,
      filterShow,
      localFilters,
      handleSearchClick,
      handleSearchChange,
      handleApplyFilters,
    ]
  );

  // Call onTotalCountChange callback when totalCount changes
  useEffect(() => {
    if (props?.onTotalCountChange) {
      props.onTotalCountChange(totalCount);
    }
  }, [totalCount, props?.onTotalCountChange]);

  return (
    <LayoutPage
      isLoadingChildren={isPageLoading}
      isShow={propData?.isShowLayout}
    >
      {searchAndFilterSection}
      <RenderTabContent
        {...propData}
        value={tabValue}
        onChange={handleTabChange}
        contentData={contentData}
        _config={{
          ...(propData?._config ?? {}),
          // Keep href enabled when explicitly requested (e.g. POS open-in-new-tab).
          enableCardHref:
            propData?._config?.enableCardHref !== undefined
              ? propData._config.enableCardHref
              : !propData?.handleCardClick,
        }}
        trackData={trackData as any}
        type={localFilters?.type ?? ''}
        handleCardClick={handleCardClickLocal}
        hasMoreData={hasMoreData}
        handleLoadMore={handleLoadMore}
        isLoadingMoreData={isLoading}
        isPageLoading={isLoading && localFilters?.offset === 0}
        tabs={tabs}
        isHideEmptyDataMessage={propData?.hasMoreData !== false}
      />
      {propData?.showHelpDesk && <HelpDesk />}
      {propData?.showBackToTop && <BackToTop />}
    </LayoutPage>
  );
}

function scrollToSavedContent(
  sessionKeys: any,
  config?: { topPadding?: number; bodyId?: string }
) {
  const scrollName = sessionKeys.scrollId;
  const keyValue = sessionStorage.getItem(scrollName);
  const scrollId = keyValue
    ? keyValue.startsWith('{')
      ? JSON.parse(keyValue)
      : {}
    : {};
  if (!scrollId.id) return;

  const el = document.getElementById(scrollId.id);
  if (el) {
    if (config?.bodyId) {
      const body = document.getElementById(config?.bodyId);
      if (body) {
        const top =
          el.getBoundingClientRect().top +
          body.scrollTop -
          (scrollId?.rowNumber === 1 && config?.topPadding
            ? config?.topPadding * 2
            : 0); // 100px top padding
        console.log('top sagar', top);
        body.scrollTo({ top, behavior: 'smooth' });
      }
    } else {
      el.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
        inline: 'nearest',
      });
    }
    sessionStorage.removeItem(scrollName);

    if (sessionKeys.filters) {
      sessionStorage.removeItem(sessionKeys.filters);
    }
  } else {
    // Retry in the next animation frame if element not yet mounted
    requestAnimationFrame(() => {
      const retryEl = document.getElementById(scrollId);
      if (retryEl) {
        retryEl.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
          inline: 'nearest',
        });
        sessionStorage.removeItem(scrollName);
        if (sessionKeys.scrollId) {
          sessionStorage.removeItem(sessionKeys.filters);
        }
      }
    });
  }
}
