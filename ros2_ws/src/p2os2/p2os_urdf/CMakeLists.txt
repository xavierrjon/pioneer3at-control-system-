cmake_minimum_required(VERSION 3.10)
project(p2os_urdf)
find_package(ament_cmake REQUIRED)
find_package(geometry_msgs REQUIRED)
find_package(sensor_msgs REQUIRED)
find_package(std_msgs REQUIRED)
find_package(rclcpp REQUIRED)
find_package(tf2_ros REQUIRED)
find_package(urdf REQUIRED)
find_package(kdl_parser REQUIRED)

if(NOT CMAKE_CXX_STANDARD)
  set(CMAKE_CXX_STANDARD 20)
  set(CMAKE_CXX_STANDARD_REQUIRED ON)
endif()

if(CMAKE_COMPILER_IS_GNUCXX OR CMAKE_CXX_COMPILER_ID MATCHES "Clang")
  add_compile_options(-Wall -Wextra)
endif()

include_directories(
  
)

add_executable(p2os_publisher src/publisher.cc)

add_executable(p2os_publisher_3at src/publisher3at.cc)
add_executable(p2os_publisher_3dx src/publisher3dx.cc)

# ROS 2 Lyrical removed ament_target_dependencies(); use imported CMake targets.
target_link_libraries(p2os_publisher
  rclcpp::rclcpp
  std_msgs::std_msgs
  sensor_msgs::sensor_msgs
  geometry_msgs::geometry_msgs
  tf2_ros::tf2_ros
  kdl_parser::kdl_parser
)
target_link_libraries(p2os_publisher_3at
  rclcpp::rclcpp
  sensor_msgs::sensor_msgs
  geometry_msgs::geometry_msgs
  tf2_ros::tf2_ros
  kdl_parser::kdl_parser
)
target_link_libraries(p2os_publisher_3dx
  rclcpp::rclcpp
  sensor_msgs::sensor_msgs
  geometry_msgs::geometry_msgs
  tf2_ros::tf2_ros
  kdl_parser::kdl_parser
)

ament_export_dependencies(tf2_ros urdf geometry_msgs sensor_msgs std_msgs kdl_parser)

install(TARGETS p2os_publisher
  RUNTIME DESTINATION lib/${PROJECT_NAME}
)

install(TARGETS p2os_publisher_3at p2os_publisher_3dx
  RUNTIME DESTINATION lib/${PROJECT_NAME}
)

install(DIRECTORY 
   launch defs meshes models
   DESTINATION share/${PROJECT_NAME}
 
)

ament_package()
