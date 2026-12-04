// pages/content-details/[identifier].tsx

'use client';
import React, { useEffect, useState, useRef } from 'react';
import dynamic from 'next/dynamic';
import {
  Avatar,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  IconButton,
  Snackbar,
  Alert,
  Typography,
} from '@mui/material';
import { useParams, useRouter } from 'next/navigation';
import { isDownloadContentEnabled } from '@shared-lib-v2/SwitchAccount/DownloadContent.config';
import {
  ExpandableText,
  findCourseUnitPath,
  useTranslation,
} from '@shared-lib';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CloseIcon from '@mui/icons-material/Close';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import { fetchContent } from '@learner/utils/API/contentService';
import { logEvent } from '@learner/utils/googleAnalytics';
import BreadCrumb from '@content-mfes/components/BreadCrumb';
import { hierarchyAPI } from '@content-mfes/services/Hierarchy';
import { CardComponent } from './List';
import DownloadIcon from '@mui/icons-material/Download';
import JotFormEmbedWithSubmit from '@learner/components/JotFormEmbed/JotFormEmbedWithSubmit';
import { CONTENT_DOWNLOAD_JOTFORM_ID } from '../../../../app.config';
import SpeakableText from '@shared-lib-v2/lib/textToSpeech/SpeakableText';
import {
  scaledFontSize,
  scaledFontSizeResponsive,
} from '@learner/utils/scaledFontSize';

const CourseUnitDetails = dynamic(() => import('@CourseUnitDetails'), {
  ssr: false,
});
const App = ({
  userIdLocalstorageName,
  contentBaseUrl,
  _config,
}: {
  userIdLocalstorageName?: string;
  contentBaseUrl?: string;
  _config?: any;
}) => {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useParams();
  const { identifier, courseId, unitId } = params || {}; // string | string[] | undefined
  const [item, setItem] = useState<{ [key: string]: any }>({});
  const [breadCrumbs, setBreadCrumbs] = useState<any>();
  const [isDownloading, setIsDownloading] = useState(false);
  const [showSuccessMessage, setShowSuccessMessage] = useState(false);
  const [showJotFormModal, setShowJotFormModal] = useState(false);
  const [pendingDownload, setPendingDownload] = useState<{
    url: string;
    name: string;
    mimeType: string;
  } | null>(null);

  let activeLink = null;
  let exitLink = null;
  let returnUrl = null;
  if (typeof window !== 'undefined') {
    const searchParams = new URLSearchParams(window.location.search);
    activeLink = searchParams.get('activeLink');
    exitLink = searchParams.get('exitLink');
    returnUrl = searchParams.get('returnUrl');
  }

  // Intercept browser back button — covers new-tab (returnUrl), explicit exitLink, and same-tab POS (activeLink).
  const effectiveExitLink = exitLink || returnUrl || activeLink;
  useEffect(() => {
    if (!effectiveExitLink) return;
    window.history.pushState({ playerPage: true }, '', window.location.href);
    const handlePopState = () => {
      window.location.href = effectiveExitLink as string;
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [effectiveExitLink]);
  useEffect(() => {
    const fetch = async () => {
      const response = await fetchContent(identifier);
      setItem({ content: response });
      // console.log('response=======>', { content: response });
      if (unitId) {
        const course = await hierarchyAPI(courseId as string);
        const keyArray = [
          'name',
          'identifier',
          'mimeType',
          {
            key: 'link',
            suffix: activeLink
              ? `?activeLink=${encodeURIComponent(activeLink)}`
              : '',
          },
        ];

        // Try finding the leaf content first
        let breadcrum = findCourseUnitPath({
          contentBaseUrl: contentBaseUrl,
          node: course,
          targetId: identifier as string,
          keyArray,
        });

        if (breadcrum) {
          // Found leaf: slice off the last entry (current content) for breadcrumb display
          setBreadCrumbs([
            { label: 'Home', link: '/themantic' },
            ...breadcrum.slice(0, -1),
          ]);
        } else {
          // Leaf content not in hierarchy (published tree may omit leaf nodes).
          // Fall back to finding the unit path instead.
          const unitBreadcrum = findCourseUnitPath({
            contentBaseUrl: contentBaseUrl,
            node: course,
            targetId: unitId as string,
            keyArray,
          });
          // Show the full unit path (no slice) so Fractions still appears in breadcrumbs
          setBreadCrumbs([
            { label: 'Home', link: '/themantic' },
            ...(unitBreadcrum || []),
          ]);
        }
      } else {
        console.log("No unitId found");
        setBreadCrumbs([
          { label: 'Home', link: '/themantic' },
          { label: response?.name },
        ]);
      }
    };
    fetch();
  }, [identifier, unitId, courseId, activeLink, contentBaseUrl]);

  if (!identifier) {
    return <div>Loading...</div>;
  }

  // Handle download after form submission
  const handleDownloadContent = async () => {
    // console.log('handleDownloadContent called');
    // console.log('Pending download data:', pendingDownload);

    if (!pendingDownload) {
      // console.error('No pending download data');
      return;
    }

    // For YouTube videos, open URL in new tab instead of downloading
    if (pendingDownload.mimeType === 'video/x-youtube') {
      setIsDownloading(true);
      try {
        // Open URL in new tab
        window.open(pendingDownload.url, '_blank', 'noopener,noreferrer');

        // Show success message after a small delay
        setIsDownloading(false);
        setPendingDownload(null);

        setTimeout(() => {
          setShowSuccessMessage(true);
        }, 300);
        // console.log('YouTube URL opened in new tab');
      } catch (error) {
        // console.error('Failed to open URL:', error);
        setIsDownloading(false);
        setPendingDownload(null);
      }
      return;
    }

    setIsDownloading(true);
    // console.log('Starting download from URL:', pendingDownload.url);

    try {
      // Fetch the file as a blob to force download
      // console.log('Fetching file...');
      const response = await fetch(pendingDownload.url);
      // console.log('Fetch response:', response);

      const blob = await response.blob();
      // console.log('Blob created:', blob);

      // Create a blob URL
      const blobUrl = window.URL.createObjectURL(blob);
      // console.log('Blob URL created:', blobUrl);

      // Create download link
      const link = document.createElement('a');
      link.href = blobUrl;

      // Set filename with proper extension
      const extension = getFileExtension(pendingDownload.mimeType) || '.bin';
      const fileName = pendingDownload.name
        ? `${pendingDownload.name}${extension}`
        : `content${extension}`;
      link.download = fileName;

      // console.log('Download filename:', fileName);

      document.body.appendChild(link);
      link.click();
      // console.log('Download link clicked');

      document.body.removeChild(link);

      // Clean up the blob URL
      window.URL.revokeObjectURL(blobUrl);

      // Show success message after a small delay to ensure modal is closed
      setIsDownloading(false);
      setPendingDownload(null);

      // Delay showing toast to ensure modal is fully closed and UI is ready
      setTimeout(() => {
        setShowSuccessMessage(true);
      }, 300);
      // console.log('Download completed successfully');
    } catch (error) {
      // console.error('Download failed:', error);
      setIsDownloading(false);
      setPendingDownload(null);
    }
  };

  // Handle JotForm submission
  const handleJotFormSubmit = () => {
    // console.log('/handleJotFormSubmit called - Form submitted!');
    // console.log('Closing modal and starting download...');
    setShowJotFormModal(false);
    // Small delay to ensure modal closes before starting download
    setTimeout(() => {
      handleDownloadContent();
    }, 100);
  };

  // Get file extension based on mimeType
  const getFileExtension = (mimeType: string): string => {
    const extensionMap: Record<string, string> = {
      'video/mp4': '.mp4',
      'video/webm': '.webm',
      'video/x-youtube': '.mp4', // YouTube videos are typically mp4
      'application/pdf': '.pdf',
      'application/epub': '.epub',
      'application/vnd.ekstep.ecml-archive': '.ecml',
      'application/vnd.ekstep.html-archive': '.zip', // HTML archives are typically zipped
      'application/vnd.ekstep.h5p-archive': '.h5p',
      'application/vnd.sunbird.question': '.json', // Questions are typically JSON
      'audio/mp3': '.mp3',
      'audio/mpeg': '.mp3',
      'audio/wav': '.wav',
    };
    return extensionMap[mimeType] || '';
  };

  // Check if mimeType is downloadable
  const isDownloadableMimeType = (mimeType: string): boolean => {
    const downloadableTypes = [
      'video/mp4',
      'video/webm',
      'application/pdf',
      'application/epub',
      'application/vnd.ekstep.ecml-archive',
      'application/vnd.ekstep.html-archive',
      'application/vnd.ekstep.h5p-archive',
      'application/vnd.sunbird.question',
      'audio/mp3',
      'audio/mpeg',
      'audio/wav',
    ];
    return downloadableTypes.includes(mimeType);
  };

  // Get program value from subdomain or domain
  const getProgramValue = () => {
    if (typeof window === 'undefined') {
      return '';
    }

    try {
      const hostname = window.location.hostname;

      // Check if hostname is an IP address (contains only numbers and dots)
      const isIPAddress = /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname);

      // If it's an IP address, return the full IP
      if (isIPAddress) {
        return hostname;
      }

      const parts = hostname.split('.');

      // If we have more than 2 parts, there's likely a subdomain
      // e.g., subdomain.example.com -> subdomain
      // e.g., example.com -> example.com
      if (parts.length > 2) {
        // Return the subdomain (first part)
        return parts[0];
      } else {
        // Return the domain (e.g., example.com)
        return hostname;
      }
    } catch (error) {
      // Fallback to current hostname
      return window.location.hostname || '';
    }
  };

  // Handle download button click
  const handleDownloadButtonClick = () => {
    // console.log('Download button clicked');
    // Store download info and show form
    const downloadData = {
      url: item.content.artifactUrl,
      name: item.content.name,
      mimeType: item.content.mimeType,
    };
    // console.log('Setting pending download:', downloadData);
    setPendingDownload(downloadData);
    setShowJotFormModal(true);
    // console.log('Modal should now open');
    logEvent({
      action: 'download_content',
      category: 'Content',
      label: item.content.name,
    });
  };

  // const onBackClick = () => {
  //   if (breadCrumbs?.length > 1) {
  //     if (breadCrumbs?.[breadCrumbs.length - 1]?.link) {
  //       router.push(breadCrumbs?.[breadCrumbs.length - 1]?.link);
  //     }
  //   } else if (contentBaseUrl) {
  //     router.back();
  //   } else {
  //     router.push(`${activeLink ? activeLink : '/content'}`);
  //   }
  // };

  return (
    <Box
      className="bs-px-5"
      sx={{
        mx: { xs: 0, sm: '1vh', md: '2vh' },
        // bs-px-5 forces 3rem !important; trim to 15px on mobile, keep 3rem on tablet/desktop
        px: { xs: '15px !important', sm: '3rem !important' },
        position: 'relative',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          mb: { xs: 1.5, sm: 2, md: 3 },
          position: 'relative',
          zIndex: 10,
          '& .MuiBreadcrumbs-root': {
            position: 'relative',
            zIndex: 11,
          },
          '& .MuiBreadcrumbs-ol': {
            position: 'relative',
            zIndex: 11,
          },
          '& .MuiBreadcrumbs-li': {
            position: 'relative',
            zIndex: 11,
          },
        }}
      >
        <BreadCrumb
          breadCrumbs={breadCrumbs}
          isShowLastLink
          customPlayerStyle={true}
          customPlayerMarginTop={25}
        />
      </Box>
      <Box sx={{ pb: { xs: 2, sm: 3, md: 5 }, px: { xs: '4px', sm: '8px', md: '12px' }, position: 'relative', zIndex: 1 }}>
        <Grid container spacing={{ xs: 2, sm: 3, md: 5 }}>
          <Grid item xs={12} sm={12} md={3.5} lg={3.5}>
            <Box
              sx={{
                display: 'flex',
                flexDirection: 'column',
                // pb: 2,
              }}
            >
              <Box
                sx={{
                  backgroundColor: 'rgba(255, 255, 255, 0.6)',
                  position: 'relative',
                  cursor: 'pointer',
                  transition: 'transform 0.2s ease-in-out',
                  boxShadow: '0 0.15rem 1.75rem 0 rgba(33, 40, 50, 0.15)',
                  border: '1px solid rgba(0, 0, 0, .125)',
                  borderRadius: '5px',
                }}
              >
                <Box
                  sx={{
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    py: { xs: 1.5, sm: 2, md: 3 },
                    position: 'relative',
                    zIndex: 1,
                  }}
                >
                  <Box>
                    <Grid
                      container
                      sx={{
                        px: { xs: 1, sm: 2, md: 3 },
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'center',
                      }}
                    >
                      <Grid item xs={9}>
                        <img
                          // height={'200px'}
                          src={
                            item?.content?.posterImage ||
                            '/images/image_ver.png'
                          }
                          alt={
                            item?.content?.name ||
                            item?.content?.title ||
                            'Content'
                          }
                          style={{ width: '100%', objectFit: 'cover' }}
                        />
                      </Grid>
                    </Grid>
                  </Box>

                  {/* Title */}
                  <Typography
                    variant="h6"
                    sx={{
                      fontWeight: '600',
                      textAlign: 'center',
                      color: '#000',
                      fontSize: scaledFontSizeResponsive({
                        xs: 18,
                        sm: 20,
                        md: 23,
                      }),
                      letterSpacing: '1px',
                      lineHeight: 1.2,
                      mt: { xs: 1, sm: 1.5, md: 2 },
                      mb: { xs: 1, sm: 1.5, md: 2 },
                      px: { xs: 1, sm: 1.5, md: 2 },
                      fontFamily: '"Montserrat", sans-serif',
                      textDecoration: 'underline',
                    }}
                  >
                    <SpeakableText
                      text={
                        item?.content?.name ||
                        item?.content?.title ||
                        'Untitled'
                      }
                    >
                      {item?.content?.name ||
                        item?.content?.title ||
                        'Untitled'}
                    </SpeakableText>
                  </Typography>

                  <Divider
                    sx={{
                      width: '100%',
                      mt: { xs: 1, sm: 1.5, md: 2 },
                      mb: { xs: 1, sm: 1.5, md: 2 },
                      height: '4px',
                      backgroundColor: '#9EB6BE',
                    }}
                  />

                  <Typography
                    sx={{
                      fontSize: scaledFontSizeResponsive({
                        xs: 14,
                        sm: 15,
                        md: 16,
                      }),
                      color: '#363d47',
                      fontWeight: '400',
                      px: { xs: 1, sm: 1.5, md: 2 },
                      fontFamily: '"Montserrat", sans-serif',
                    }}
                  >
                    <SpeakableText
                      text={
                        item?.content?.description || 'No description'
                      }
                    >
                      {item?.content?.description || 'No description'}
                    </SpeakableText>
                  </Typography>
                </Box>
              </Box>
            </Box>
          </Grid>
          <Grid item xs={12} sm={12} md={8.5} lg={8.5}>
            <PlayerBox
              userIdLocalstorageName={userIdLocalstorageName}
              item={item}
              identifier={identifier}
              courseId={courseId}
              unitId={unitId}
              exitLink={exitLink || returnUrl || activeLink}
              {..._config?.player}
            />
            {item?.content?.artifactUrl &&
              isDownloadableMimeType(item?.content?.mimeType) &&
              isDownloadContentEnabled() && (
                <Box sx={{ mt: { xs: 1.5, sm: 2, md: 3 }, display: 'flex', justifyContent: 'center' }}>
                  <Button
                    variant="contained"
                    onClick={handleDownloadButtonClick}
                    disabled={isDownloading}
                    startIcon={
                      isDownloading ? (
                        <CircularProgress size={20} color="inherit" />
                      ) : (
                        <DownloadIcon />
                      )
                    }
                    sx={{
                      backgroundColor: '#000',
                      color: '#fff',
                      padding: '12px 24px',
                      fontSize: scaledFontSize(16),
                      fontWeight: 600,
                      textTransform: 'none',
                      '&:hover': {
                        backgroundColor: '#333',
                      },
                      '&:disabled': {
                        backgroundColor: '#666',
                        color: '#fff',
                      },
                    }}
                  >
                    {isDownloading
                      ? item?.content?.mimeType === 'video/x-youtube'
                        ? 'Opening...'
                        : 'Downloading...'
                      : item?.content?.mimeType === 'video/x-youtube'
                      ? 'Open in New Tab'
                      : 'Download Content'}
                  </Button>
                </Box>
              )}
          </Grid>
        </Grid>
      </Box>

      {/* Success Snackbar */}
      <Snackbar
        open={showSuccessMessage}
        autoHideDuration={3000}
        onClose={() => setShowSuccessMessage(false)}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        sx={{ zIndex: 9999 }}
      >
        <Alert
          onClose={() => setShowSuccessMessage(false)}
          severity="success"
          sx={{ width: '100%' }}
        >
          {item?.content?.mimeType === 'video/x-youtube'
            ? 'Content opened in new tab successfully!'
            : 'Content downloaded successfully!'}
        </Alert>
      </Snackbar>

      {/* JotForm Modal */}
      <Dialog
        open={showJotFormModal}
        onClose={() => setShowJotFormModal(false)}
        fullScreen
        sx={{
          '& .MuiDialog-paper': {
            margin: 0,
            maxHeight: '100vh',
          },
        }}
        PaperProps={{
          sx: {
            width: {
              xs: '100%',
              sm: '80%',
              md: '60%',
              lg: '50%',
            },
            maxWidth: '100%',
            maxHeight: '100vh',
          },
        }}
      >
        <DialogTitle
          sx={{
            m: 0,
            p: 2,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Typography variant="h1" sx={{ fontWeight: 800 }}>
            Download Content Form
          </Typography>
          <IconButton
            aria-label="close"
            onClick={() => setShowJotFormModal(false)}
            sx={{
              color: (theme) => theme.palette.grey[500],
            }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ p: 0, height: '100%' }}>
          <JotFormEmbedWithSubmit
            formId={CONTENT_DOWNLOAD_JOTFORM_ID}
            queryParams={{
              programName: item?.content?.name || 'Unknown Program',
              program: getProgramValue(),
            }}
            onSubmit={handleJotFormSubmit}
          />
        </DialogContent>
      </Dialog>
    </Box>
  );
};

export default App;




const PlayerBox = ({
  identifier,
  courseId,
  unitId,
  userIdLocalstorageName,
  item,
  exitLink,
}: any) => {
  const playerRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // The sbplayer iframe is hosted on a different origin (NEXT_PUBLIC_LEARNER_SBPLAYER).
  // When its Exit button runs `window.top.location.href = exitLink`, a relative
  // exitLink would resolve against the iframe's origin, switching the domain.
  // Resolve exitLink to an absolute URL on the current (parent) origin so the
  // player navigates back to the correct domain.
  const absoluteExitLink =
    exitLink && typeof window !== 'undefined'
      ? new URL(exitLink, window.location.origin).href
      : exitLink;

  // Check if content is video type (videos have their own fullscreen controls)
  const isVideoType = item?.content?.mimeType?.startsWith('video/');

  useEffect(() => {
    document.body.style.overflow = isFullscreen ? "hidden" : "auto";
  }, [isFullscreen]);

  const toggleFullscreen = async () => {
    const element = playerRef.current;
    if (!element) return;

    const isFs =
      document.fullscreenElement ||
      (document as any).webkitFullscreenElement;

    try {
      if (!isFs && !isFullscreen) {
        if (element.requestFullscreen) {
          await element.requestFullscreen();
          setIsFullscreen(true);
        } else if ((element as any).webkitRequestFullscreen) {
          await (element as any).webkitRequestFullscreen();
          setIsFullscreen(true);
        } else {
          // iOS fallback
          element.style.position = "fixed";
          element.style.top = "0";
          element.style.left = "0";
          element.style.width = "100vw";
          element.style.height = "100dvh";
          element.style.zIndex = "999999";
          element.style.background = "#000";
          element.style.paddingTop = "0";
          
          setIsFullscreen(true);


          
        }
      } else {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
          setIsFullscreen(false);
        } else if ((document as any).webkitExitFullscreen) {
          await (document as any).webkitExitFullscreen();
          setIsFullscreen(false);
        } else {
          // exit fallback
          element.removeAttribute("style");
          setIsFullscreen(false);
        }
      }
    } catch (err) {
      console.error("Fullscreen error:", err);
    }
  };

  return (
    <Box sx={{ width: "100%", position: "relative" }}>
      <Box
        ref={playerRef}
        sx={{
          position: "relative",
          width: "100%",
          paddingTop: isFullscreen ? "0" : "56.25%",
          height: isFullscreen ? "100vh" : "auto",
          background: "#000",
        }}
      >
      <iframe
  src={`${process.env.NEXT_PUBLIC_LEARNER_SBPLAYER}?identifier=${identifier}${
    courseId && unitId ? `&courseId=${courseId}&unitId=${unitId}` : ""
  }${
    absoluteExitLink ? `&exitLink=${encodeURIComponent(absoluteExitLink)}` : ""
  }${
    userIdLocalstorageName
      ? `&userId=${localStorage.getItem(userIdLocalstorageName)}`
      : ""
  }${typeof window !== 'undefined' ? `&firstName=${localStorage.getItem('firstName')}&lastName=${localStorage.getItem('lastName')}` : ''}`}
  style={{
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    border: "none",
  }}
  allowFullScreen
/>

        {/* Fullscreen toggle INSIDE container - Hide for video types as they have their own fullscreen controls */}
        {!isVideoType && (
          <IconButton
            onClick={toggleFullscreen}
            sx={{
              position: "absolute",
              bottom: 16,
              right: 12,
              zIndex: 99999,
              background: "rgba(0,0,0,0.6)",
              color: "#fff",
              width: 42,
              height: 42,
              "&:hover": {
                background: "rgba(0,0,0,0.8)",
              },
            }}
          >
            {isFullscreen ? <FullscreenExitIcon /> : <FullscreenIcon />}
          </IconButton>
        )}
      </Box>
    </Box>
  );
};






