import { post, get } from '@shared-lib';
import { API_ENDPOINTS, COURSE_L2_ENDPOINTS } from './EndUrls';
import { AxiosHeaderValue } from 'axios';
export interface courseWiseLernerListParam {
  limit?: number;
  offset?: number;
  filters: {
    status?: string[];
    userId?: string[];
  };
}

export const hierarchyAPI = async (doId: string, params?: object) => {
  try {
    // Ensure the environment variable is defined
    const searchApiUrl = process.env.NEXT_PUBLIC_MIDDLEWARE_URL;
    if (!searchApiUrl) {
      throw new Error('Search API URL environment variable is not configured');
    }

    // Execute the request
    const response = await get(
      `${searchApiUrl}/api/course/v1/hierarchy/${doId}`,
      { params: params as AxiosHeaderValue, maxBodyLength: Infinity }
    );
    const res = response?.data?.result?.content;

    return res;
  } catch (error) {
    console.error('Error in ContentSearch:', error);
    return { error };
  }
};

export const fetchContent = async (identifier: any) => {
  try {
    const API_URL = `${process.env.NEXT_PUBLIC_MIDDLEWARE_URL}/api/content/v1/read/${identifier}`;
    // se_subjects, primaryCategory and leafNodesCount feed the title and
    // description templates; the read API omits them unless asked for.
    const FIELDS =
      'description,name,appIcon,posterImage,artifactUrl,mimeType,contentLanguage,program,se_subjects,primaryCategory,leafNodesCount';
    const LICENSE_DETAILS = 'name,description,url';
    const MODE = 'edit';
    const response = await get(
      //`${API_URL}?fields=${FIELDS}&mode=${MODE}&licenseDetails=${LICENSE_DETAILS}`
      `${API_URL}?fields=${FIELDS}&licenseDetails=${LICENSE_DETAILS}`
    );

    return response?.data?.result?.content;
  } catch (error) {
    console.error('Error fetching content:', error);
    return null;
  }
};

// Analytics-only read: no mode=edit, so it also succeeds for anonymous visitors.
export const fetchContentMeta = async (identifier: string) => {
  try {
    const API_URL = `${process.env.NEXT_PUBLIC_MIDDLEWARE_URL}/api/content/v1/read/${identifier}`;
    const FIELDS = 'name,mimeType,contentLanguage,program';
    const response = await get(`${API_URL}?fields=${FIELDS}`);

    return response?.data?.result?.content ?? null;
  } catch (error) {
    console.error('Error fetching content meta:', error);
    return null;
  }
};

export const ContentSearch = async ({
  query,
  filters,
  fields,
  sort_by,
  limit = 5,
  offset = 0,
}: {
  query?: string;
  filters?: object;
  fields?: string[];
  sort_by?: object;
  limit?: number;
  offset?: number;
}) => {
  try {
    // Ensure the environment variable is defined
    const searchApiUrl = process.env.NEXT_PUBLIC_MIDDLEWARE_URL;
    if (!searchApiUrl) {
      throw new Error('Search API URL environment variable is not configured');
    }
    // Axios request configuration
    const data = {
      request: {
        filters: {
          ...filters,
          //   status: ['live'],
          //   primaryCategory: [
          //     'Course',
          //     'Learning Resource',
          //     'Practice Question Set',
          //   ],
          //   channel: localStorage.getItem('channelId'),
        },
        fields: fields || [
          'name',
          'englishName',
          'appIcon',
          'description',
          'posterImage',
          'mimeType',
          'identifier',
          'leafNodes',
          'se_subjects',
        ],
        sort_by,
        query,
        limit,
        offset,
      },
    };

    // Execute the request
    const response = await post(
      `${searchApiUrl}/action/composite/v3/search`,
      data
    );
    const res = response?.data;

    return res;
  } catch (error) {
    console.error('Error in ContentSearch:', error);
    throw error;
  }
};

export const fetchUserCoursesWithContent = async (
  userId: string,
  tenantId: string
) => {
  try {
    // First API call to get course IDs
    const API_URL = `${process.env.NEXT_PUBLIC_MIDDLEWARE_URL}/tracking/user_certificate/status/search`;

    const response = await post(API_URL, {
      filters: {
        status: ['completed', 'viewCertificate'],
        tenantId,
        userId,
      },
      offset: 0,
    });

    const courseIds = response?.data?.result?.data ?? [];
    let topicGroups = [];
    if (courseIds.length > 0) {
      const resultCourses = await ContentSearch({
        filters: {
          identifier: courseIds.map((c: any) => c.courseId),
          status: ['live'],
          primaryCategory: [
            'Course',
            'Learning Resource',
            'Practice Question Set',
          ],
          channel: localStorage.getItem('channelId'),
          ...(JSON.parse(localStorage.getItem('filter') ?? '{}') ?? {}),
        },
      });

      const allCourses = resultCourses?.result?.content ?? [];

      // Group courses by topic
      topicGroups = allCourses?.reduce(
        (
          acc: {
            topic: string;
            courses: { name: string; courseId: string }[];
          }[],
          course: {
            name: string;
            identifier: string;
            se_subjects: string[];
          }
        ) => {
          course?.se_subjects?.forEach((topic: string) => {
            const existingGroup = acc.find((group) => group.topic === topic);
            if (existingGroup) {
              if (
                !existingGroup.courses.some(
                  (c) => c.courseId === course.identifier
                )
              ) {
                existingGroup.courses.push({
                  name: course.name,
                  courseId: course.identifier,
                });
              }
            } else {
              acc.push({
                topic,
                courses: [
                  {
                    name: course.name,
                    courseId: course.identifier,
                  },
                ],
              });
            }
          });
          return acc;
        },
        []
      );
    }
    return topicGroups;
  } catch (error) {
    console.error('Error fetching user courses with content:', error);
    throw error;
  }
};

export const createL2Course = async (userData: {
  first_name: string;
  middle_name: string;
  last_name: string;
  mother_name: string;
  gender: string;
  email_address: string;
  dob: string;
  qualification: string;
  phone_number: string;
  state: string;
  district: string;
  block: string;
  village: string;
  blood_group: string;
  userId: string;
  courseId: string;
  courseName: string;
  topicName: string;
}) => {
  try {
    const response = await post(COURSE_L2_ENDPOINTS, userData);
    return response?.data;
  } catch (error) {
    console.error('Error saving user to Salesforce:', error);
    throw error;
  }
};

export const courseWiseLernerList = async ({
  limit,
  offset,
  filters,
}: courseWiseLernerListParam): Promise<any> => {
  const apiUrl: string = API_ENDPOINTS.courseWiseLernerList;
  try {
    const response = await post(apiUrl, {
      limit,
      filters,
      offset,
    });
    return response?.data?.result;
  } catch (error) {
    console.error('error in getting user list', error);
    throw error;
  }
};
export const getfilterList = async (): Promise<any> => {
  const apiUrl: string = `/action/data/v1/form/read`;

  try {
    const response = await post(apiUrl, {
      request: {
        action: 'review',
        subType: 'resource',
      },
    });
    return response?.data?.result?.form?.data?.fields;
  } catch (error) {
    console.error('Error in getting Framework Details', error);
    return error;
  }
};
